import { describe, expect, it } from 'vitest';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';
import { loadCostOfLivingSnapshot } from '../src/cost-of-living-snapshot.js';
import { loadFxSnapshot } from '../src/fx-snapshot.js';
import { loadInflationSnapshot } from '../src/inflation-snapshot.js';
import { loadMortgageSnapshot } from '../src/mortgage-snapshot.js';
import { storedCostQuotesForCountry, storedInflationQuotesForCountry, storedMortgageQuotesForCountry } from '../src/compare.js';
import { clearCountryListFilterText, countryListClearFilterPath, countryListPage, countryListPath, countriesWithStoredCostOfLivingFigures, countriesWithStoredInflationFigures, countriesWithStoredMortgageRates, countriesWithStoredUsdExchangeRates, parseCostOnlyFilter, parseFxOnlyFilter, parseMortgageOnlyFilter, selectedCountryListFilterText, sharedCountryListFilterMatchCountText, sharedCountryListFilterNoneMatchText, storedUsdExchangeQuotesForCountry } from '../src/country-list.js';
import { knownCountries, missingPublishedMortgageRateText, missingStoredCostOfLivingFigureText, missingStoredExchangeRateText, missingStoredInflationFigureText } from '../src/country-page.js';
import { costOfLivingQuotes, exchangeQuotes, inflationQuotes, mortgageQuotes } from '../src/rates.js';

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
    expect(parseCostOnlyFilter('1')).toBe(true);
    expect(parseCostOnlyFilter('only')).toBe(true);
    expect(parseCostOnlyFilter('')).toBe(false);
    expect(parseCostOnlyFilter('no')).toBe(false);
    expect(countryListPath({ cost: '1' })).toBe('/countries?cost=1');
    expect(countryListPath({ q: 'Japan', cost: '1' })).toBe('/countries?q=Japan&cost=1');
    expect(countryListPath({ q: 'yen', mortgage: '1', cost: '1' })).toBe('/countries?q=yen&mortgage=1&cost=1');
    expect(parseFxOnlyFilter('1')).toBe(true);
    expect(parseFxOnlyFilter('only')).toBe(true);
    expect(parseFxOnlyFilter('')).toBe(false);
    expect(parseFxOnlyFilter('no')).toBe(false);
    expect(countryListPath({ fx: '1' })).toBe('/countries?fx=1');
    expect(countryListPath({ q: 'Japan', fx: '1' })).toBe('/countries?q=Japan&fx=1');
    expect(countryListPath({ q: 'yen', mortgage: '1', cost: '1', fx: '1' })).toBe('/countries?q=yen&mortgage=1&cost=1&fx=1');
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

  it('says plainly when no stored cost-of-living figure is available, and keeps measure, year, and source when one is shown', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const withCost = countriesWithStoredCostOfLivingFigures(data.costOfLiving);
    expect(withCost.has('SS')).toBe(false);
    expect(withCost.has('VE')).toBe(false);
    expect(withCost.has('US')).toBe(true);
    expect(withCost.has('JP')).toBe(true);
    expect(storedCostQuotesForCountry(data.costOfLiving, 'SS')).toEqual([]);
    expect(storedCostQuotesForCountry(data.costOfLiving, 'VE')).toEqual([]);

    const page = await app.inject({ url: '/countries' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Show only countries with a stored cost-of-living figure');
    expect(page.body).toContain('data-country="SS"');
    expect(page.body).toContain('data-country="VE"');
    expect(page.body).toContain(missingStoredCostOfLivingFigureText('South Sudan'));
    expect(page.body).toContain(missingStoredCostOfLivingFigureText('Venezuela, RB'));
    expect(page.body).toContain('A stored cost-of-living figure is available for United States.');
    const usCost = storedCostQuotesForCountry(data.costOfLiving, 'US')[0]!;
    expect(page.body).toContain(usCost.measure);
    expect(page.body).toContain(`year ${usCost.period}`);
    expect(page.body).toContain(`Year used: ${usCost.period}`);
    expect(page.body).toContain('Measure used:');
    expect(page.body).toContain(usCost.source_name);
    expect(page.body).toContain('not a precise personal budget');
    expect(page.body).toContain('without ranking one above another');
    expect(page.body).toContain('not personal financial advice');
    expect(page.body).not.toContain('Bloomberg');
    await app.close();
  });

  it('lets someone show only countries that have a stored cost-of-living figure', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const withCost = [...countriesWithStoredCostOfLivingFigures(data.costOfLiving)].sort();
    const page = await app.inject({ url: '/countries?cost=1' });

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('name="cost" value="1" checked');
    expect(page.body).toContain('Showing only countries with a stored cost-of-living figure');
    expect(page.body).toContain('data-country="US"');
    expect(page.body).toContain('data-country="JP"');
    expect(page.body).not.toContain('data-country="SS"');
    expect(page.body).not.toContain('data-country="VE"');
    expect(page.body).not.toContain(missingStoredCostOfLivingFigureText('South Sudan'));
    expect(page.body).not.toContain('href="/country/SS"');
    for (const code of withCost) {
      expect(page.body).toContain(`data-country="${code}"`);
    }
    const usCost = storedCostQuotesForCountry(data.costOfLiving, 'US')[0]!;
    expect(page.body).toContain(usCost.measure);
    expect(page.body).toContain(`year ${usCost.period}`);
    expect(page.body).toContain(usCost.source_name);
    expect(page.body).toContain('not a precise personal budget');
    expect(costOfLivingQuotes(data.costOfLiving).every((quote) => quote.kind === 'cost_of_living')).toBe(true);
    await app.close();
  });

  it('keeps the missing cost-of-living statement on a searched country that has no stored figure', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const southSudan = await app.inject({ url: '/countries?q=South%20Sudan' });
    expect(southSudan.statusCode).toBe(200);
    expect(southSudan.body).toContain('data-country="SS"');
    expect(southSudan.body).toContain(missingStoredCostOfLivingFigureText('South Sudan'));
    expect(southSudan.body).not.toContain('data-country="US"');
    expect(southSudan.body).not.toContain('Measure used:');
    expect(southSudan.body).not.toContain('Year used:');

    const filteredSouthSudan = await app.inject({ url: '/countries?q=South%20Sudan&cost=1' });
    expect(filteredSouthSudan.statusCode).toBe(200);
    expect(filteredSouthSudan.body).toContain('No countries with a stored cost-of-living figure matched “South Sudan”');
    expect(filteredSouthSudan.body).toContain('PriceMCP does not invent a missing figure');
    expect(filteredSouthSudan.body).not.toContain('data-country="SS"');

    const japan = await app.inject({ url: '/countries?q=Japan&cost=1' });
    const data = snapshots();
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    expect(japan.statusCode).toBe(200);
    expect(japan.body).toContain('data-country="JP"');
    expect(japan.body).toContain(japanCost.measure);
    expect(japan.body).toContain(`year ${japanCost.period}`);
    expect(japan.body).toContain(`Year used: ${japanCost.period}`);
    expect(japan.body).toContain(japanCost.source_name);
    expect(japan.body).toContain('not a precise personal budget');
    expect(japan.body).not.toContain(missingStoredCostOfLivingFigureText('Japan'));
    await app.close();
  });

  it('shows the measure and year used and the source next to each stored cost-of-living figure on the country list', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const page = await app.inject({ url: '/countries' });
    const countryCard = (html: string, code: string) => {
      const start = html.indexOf(`data-country="${code}"`);
      expect(start).toBeGreaterThan(-1);
      const next = html.indexOf('data-country="', start + 1);
      return html.slice(start, next === -1 ? undefined : next);
    };

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Next to each stored cost-of-living figure, PriceMCP shows the measure and year used and its source.');
    expect(page.body).toContain('Each stored cost-of-living figure shows the measure and year used, and its source.');

    for (const code of ['US', 'JP', 'DE'] as const) {
      const quotes = storedCostQuotesForCountry(data.costOfLiving, code);
      expect(quotes.length).toBeGreaterThan(0);
      const card = countryCard(page.body, code);
      expect(card).toContain(`A stored cost-of-living figure is available for ${quotes[0]!.country_name}.`);
      expect(card).toContain('Each figure shows the measure and year used, and its source.');
      expect(card).not.toContain(missingStoredCostOfLivingFigureText(quotes[0]!.country_name));
      for (const quote of quotes) {
        expect(card).toContain(`data-cost-source="${quote.source}"`);
        expect(card).toContain(`data-cost-year="${quote.period}"`);
        expect(card).toContain(`Measure used: ${quote.measure}`);
        expect(card).toContain(`Year used: ${quote.period}`);
        expect(card).toContain(`year ${quote.period}`);
        expect(card).toContain(quote.source_name);
        expect(card).toContain('not a precise personal budget');
      }
    }

    const southSudan = countryCard(page.body, 'SS');
    expect(southSudan).toContain(missingStoredCostOfLivingFigureText('South Sudan'));
    expect(southSudan).not.toContain('Measure used:');
    expect(southSudan).not.toContain('Year used:');
    expect(southSudan).not.toContain('data-cost-source=');

    const venezuela = countryCard(page.body, 'VE');
    expect(venezuela).toContain(missingStoredCostOfLivingFigureText('Venezuela, RB'));
    expect(venezuela).not.toContain('Measure used:');
    expect(venezuela).not.toContain('Year used:');

    const filtered = await app.inject({ url: '/countries?cost=1' });
    const japanQuotes = storedCostQuotesForCountry(data.costOfLiving, 'JP');
    const japanCard = countryCard(filtered.body, 'JP');
    for (const quote of japanQuotes) {
      expect(japanCard).toContain(`Measure used: ${quote.measure}`);
      expect(japanCard).toContain(`Year used: ${quote.period}`);
      expect(japanCard).toContain(quote.source_name);
    }
    expect(filtered.body).not.toContain('data-country="SS"');
    expect(filtered.body).not.toContain(missingStoredCostOfLivingFigureText('South Sudan'));
    expect(page.body).not.toContain('Bloomberg');
    await app.close();
  });

  it('shows what each stored inflation figure measures, with its source and date, on the country list', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const withInflation = countriesWithStoredInflationFigures(data.inflation);
    expect(withInflation.has('NP')).toBe(false);
    expect(withInflation.has('ZW')).toBe(false);
    expect(withInflation.has('US')).toBe(true);
    expect(withInflation.has('JP')).toBe(true);
    expect(storedInflationQuotesForCountry(data.inflation, 'NP')).toEqual([]);
    expect(storedInflationQuotesForCountry(data.inflation, 'ZW')).toEqual([]);

    const page = await app.inject({ url: '/countries' });
    const countryCard = (html: string, code: string) => {
      const start = html.indexOf(`data-country="${code}"`);
      expect(start).toBeGreaterThan(-1);
      const next = html.indexOf('data-country="', start + 1);
      return html.slice(start, next === -1 ? undefined : next);
    };
    const formatShownDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Next to each stored inflation figure, PriceMCP shows what it measures, its source, and its date.');
    expect(page.body).toContain('Each stored inflation figure shows what it measures, its source, and its date.');
    expect(page.body).toContain('If no stored inflation figure is available, PriceMCP says so instead of inventing one.');

    for (const code of ['US', 'JP', 'DE'] as const) {
      const quotes = storedInflationQuotesForCountry(data.inflation, code);
      expect(quotes.length).toBeGreaterThan(0);
      const card = countryCard(page.body, code);
      expect(card).toContain(`A stored inflation figure is available for ${quotes[0]!.country_name}.`);
      expect(card).toContain('Each figure shows what it measures, its source, and its date.');
      expect(card).not.toContain(missingStoredInflationFigureText(quotes[0]!.country_name));
      for (const quote of quotes) {
        expect(card).toContain(`data-inflation-source="${quote.source}"`);
        expect(card).toContain(`data-inflation-period="${quote.period}"`);
        expect(card).toContain('What this measures');
        expect(card).toContain(quote.measure);
        expect(card).toContain(quote.source_name);
        expect(card).toContain(formatShownDate(quote.observed_at));
      }
    }

    const nepal = countryCard(page.body, 'NP');
    expect(nepal).toContain(missingStoredInflationFigureText('Nepal'));
    expect(nepal).toContain('No stored inflation figure is available for Nepal');
    expect(nepal).not.toContain('What this measures');
    expect(nepal).not.toContain('data-inflation-source=');

    const zimbabwe = countryCard(page.body, 'ZW');
    expect(zimbabwe).toContain(missingStoredInflationFigureText('Zimbabwe'));
    expect(zimbabwe).not.toContain('What this measures');
    expect(zimbabwe).not.toContain('data-inflation-source=');

    const searchedNepal = await app.inject({ url: '/countries?q=Nepal' });
    expect(searchedNepal.statusCode).toBe(200);
    expect(searchedNepal.body).toContain('data-country="NP"');
    expect(searchedNepal.body).toContain(missingStoredInflationFigureText('Nepal'));
    expect(searchedNepal.body).not.toContain('data-country="US"');

    const searchedJapan = await app.inject({ url: '/countries?q=Japan' });
    const japanQuotes = storedInflationQuotesForCountry(data.inflation, 'JP');
    const japanCard = countryCard(searchedJapan.body, 'JP');
    expect(searchedJapan.statusCode).toBe(200);
    for (const quote of japanQuotes) {
      expect(japanCard).toContain('What this measures');
      expect(japanCard).toContain(quote.measure);
      expect(japanCard).toContain(quote.source_name);
      expect(japanCard).toContain(formatShownDate(quote.observed_at));
    }
    expect(japanCard).not.toContain(missingStoredInflationFigureText('Japan'));

    const withoutInflation = {
      ...data,
      inflation: { generated_at: data.inflation.generated_at, quotes: data.inflation.quotes.filter((quote) => !('country' in quote) || quote.country !== 'US') }
    };
    const stripped = countryListPage(withoutInflation);
    const strippedUs = countryCard(stripped, 'US');
    expect(strippedUs).toContain(missingStoredInflationFigureText('United States'));
    expect(strippedUs).not.toContain('data-inflation-source=');
    expect(inflationQuotes(data.inflation).every((quote) => quote.kind === 'inflation')).toBe(true);
    expect(page.body).toContain('without ranking one above another');
    expect(page.body).toContain('not personal financial advice');
    expect(page.body).not.toContain('Bloomberg');
    await app.close();
  });

  it('says plainly when no stored exchange rate is available, and keeps source and date when a rate is shown', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const withFx = countriesWithStoredUsdExchangeRates(data);
    expect(withFx.has('US')).toBe(false);
    expect(withFx.has('AR')).toBe(false);
    expect(withFx.has('SS')).toBe(false);
    expect(withFx.has('JP')).toBe(true);
    expect(withFx.has('VE')).toBe(true);
    expect(storedUsdExchangeQuotesForCountry(data.fx, 'US')).toEqual([]);
    expect(storedUsdExchangeQuotesForCountry(data.fx, 'AR')).toEqual([]);
    expect(storedUsdExchangeQuotesForCountry(data.fx, 'JP').length).toBeGreaterThan(0);

    const page = await app.inject({ url: '/countries' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Show only countries with a stored exchange rate against the US dollar');
    expect(page.body).toContain('data-country="US"');
    expect(page.body).toContain('data-country="AR"');
    expect(page.body).toContain('data-country="SS"');
    expect(page.body).toContain(missingStoredExchangeRateText('United States'));
    expect(page.body).toContain(missingStoredExchangeRateText('Argentina'));
    expect(page.body).toContain(missingStoredExchangeRateText('South Sudan'));
    expect(page.body).toContain('A stored exchange rate against the US dollar is available for Japan.');
    const japanFx = storedUsdExchangeQuotesForCountry(data.fx, 'JP')[0]!;
    const japanDate = new Date(japanFx.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    expect(page.body).toContain(`${japanFx.base} → ${japanFx.quote}`);
    expect(page.body).toContain(japanFx.source_name);
    expect(page.body).toContain(japanDate);
    expect(page.body).toContain('quoted conversion, not a bank’s customer price');
    expect(page.body).toContain('without ranking one above another');
    expect(page.body).toContain('not personal financial advice');
    expect(page.body).not.toContain('Bloomberg');
    await app.close();
  });

  it('lets someone show only countries that have a stored exchange rate against the US dollar', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const withFx = [...countriesWithStoredUsdExchangeRates(data)].sort();
    const page = await app.inject({ url: '/countries?fx=1' });

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('name="fx" value="1" checked');
    expect(page.body).toContain('Showing only countries with a stored exchange rate against the US dollar');
    expect(page.body).toContain('data-country="JP"');
    expect(page.body).toContain('data-country="DE"');
    expect(page.body).toContain('data-country="VE"');
    expect(page.body).not.toContain('data-country="US"');
    expect(page.body).not.toContain('data-country="AR"');
    expect(page.body).not.toContain('data-country="SS"');
    expect(page.body).not.toContain(missingStoredExchangeRateText('United States'));
    expect(page.body).not.toContain('href="/country/US"');
    for (const code of withFx) {
      expect(page.body).toContain(`data-country="${code}"`);
    }
    const japanFx = storedUsdExchangeQuotesForCountry(data.fx, 'JP')[0]!;
    const japanDate = new Date(japanFx.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    expect(page.body).toContain(japanFx.source_name);
    expect(page.body).toContain(japanDate);
    expect(exchangeQuotes(data.fx).every((quote) => quote.kind === 'exchange_rate')).toBe(true);
    await app.close();
  });

  it('keeps the missing exchange-rate statement on a searched country that has no stored rate', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const argentina = await app.inject({ url: '/countries?q=Argentina' });
    expect(argentina.statusCode).toBe(200);
    expect(argentina.body).toContain('data-country="AR"');
    expect(argentina.body).toContain(missingStoredExchangeRateText('Argentina'));
    expect(argentina.body).not.toContain('data-country="JP"');
    expect(argentina.body).not.toContain('USD → JPY');

    const filteredArgentina = await app.inject({ url: '/countries?q=Argentina&fx=1' });
    expect(filteredArgentina.statusCode).toBe(200);
    expect(filteredArgentina.body).toContain('No countries with a stored exchange rate against the US dollar matched “Argentina”');
    expect(filteredArgentina.body).toContain('PriceMCP does not invent a missing exchange rate');
    expect(filteredArgentina.body).not.toContain('data-country="AR"');

    const unitedStates = await app.inject({ url: '/countries?q=United%20States' });
    expect(unitedStates.statusCode).toBe(200);
    expect(unitedStates.body).toContain('data-country="US"');
    expect(unitedStates.body).toContain(missingStoredExchangeRateText('United States'));
    expect(unitedStates.body).not.toContain('data-country="JP"');

    const japan = await app.inject({ url: '/countries?q=Japan&fx=1' });
    const data = snapshots();
    const japanFx = storedUsdExchangeQuotesForCountry(data.fx, 'JP')[0]!;
    const japanDate = new Date(japanFx.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    expect(japan.statusCode).toBe(200);
    expect(japan.body).toContain('data-country="JP"');
    expect(japan.body).toContain(`${japanFx.base} → ${japanFx.quote}`);
    expect(japan.body).toContain(japanFx.source_name);
    expect(japan.body).toContain(japanDate);
    expect(japan.body).not.toContain(missingStoredExchangeRateText('Japan'));
    await app.close();
  });

  it('lets people copy or share a link that keeps the stored-figure country-list filter', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const htmlShare = (path: string) => path.replace(/&/g, '&amp;');
    const formatShownDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

    const unfiltered = await app.inject({ url: '/countries', headers: { host: 'pricemcp.test' } });
    expect(unfiltered.statusCode).toBe(200);
    expect(unfiltered.body).toContain('Share this country list');
    expect(unfiltered.body).toContain('Copy link');
    expect(unfiltered.body).toContain('data-share-url="/countries"');
    expect(unfiltered.body).toContain('Each shown figure keeps its source, date, and what it measures.');

    const mortgagePath = countryListPath({ mortgage: '1' });
    expect(mortgagePath).toBe('/countries?mortgage=1');
    const mortgagePage = await app.inject({ url: '/countries?mortgage=only', headers: { host: 'pricemcp.test' } });
    expect(mortgagePage.statusCode).toBe(200);
    expect(mortgagePage.body).toContain('Share this filtered country list');
    expect(mortgagePage.body).toContain('Copy link');
    expect(mortgagePage.body).toContain(`data-share-url="${htmlShare(mortgagePath)}"`);
    expect(mortgagePage.body).toContain(`rel="canonical" href="http://pricemcp.test${htmlShare(mortgagePath)}"`);
    expect(mortgagePage.body).toContain('Anyone with this link can open the same filtered country list, showing only countries with a stored published mortgage rate.');
    expect(mortgagePage.body).toContain('Each shown figure keeps its source, date, and what it measures.');

    const sharedMortgage = await app.inject({ url: mortgagePath });
    expect(sharedMortgage.statusCode).toBe(200);
    expect(sharedMortgage.body).toContain('Showing only countries with a stored published mortgage rate');
    expect(sharedMortgage.body).toContain('data-country="US"');
    expect(sharedMortgage.body).not.toContain('data-country="JP"');
    const usMortgage = storedMortgageQuotesForCountry(data.mortgages, 'US')[0]!;
    expect(sharedMortgage.body).toContain(usMortgage.product);
    expect(sharedMortgage.body).toContain(usMortgage.source_name);
    expect(sharedMortgage.body).toContain(formatShownDate(usMortgage.observed_at));
    expect(sharedMortgage.body).toContain(usMortgage.measure);
    expect(sharedMortgage.body).toContain('lender survey');
    expect(sharedMortgage.body).toContain('not a central-bank policy rate');

    const costPath = countryListPath({ cost: '1' });
    const costPage = await app.inject({ url: '/countries?cost=1&utm=share', headers: { host: 'pricemcp.test' } });
    expect(costPage.body).toContain(`data-share-url="${htmlShare(costPath)}"`);
    expect(costPage.body).toContain('showing only countries with a stored cost-of-living figure');
    const sharedCost = await app.inject({ url: costPath });
    expect(sharedCost.body).toContain('Showing only countries with a stored cost-of-living figure');
    expect(sharedCost.body).toContain('data-country="JP"');
    expect(sharedCost.body).not.toContain('data-country="SS"');
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    expect(sharedCost.body).toContain(japanCost.measure);
    expect(sharedCost.body).toContain(`year ${japanCost.period}`);
    expect(sharedCost.body).toContain(japanCost.source_name);
    expect(sharedCost.body).toContain(formatShownDate(japanCost.observed_at));
    expect(sharedCost.body).toContain('not a precise personal budget');

    const fxPath = countryListPath({ fx: '1' });
    const fxPage = await app.inject({ url: fxPath, headers: { host: 'pricemcp.test' } });
    expect(fxPage.body).toContain(`data-share-url="${htmlShare(fxPath)}"`);
    expect(fxPage.body).toContain('showing only countries with a stored exchange rate against the US dollar');
    const sharedFx = await app.inject({ url: fxPath });
    expect(sharedFx.body).toContain('Showing only countries with a stored exchange rate against the US dollar');
    expect(sharedFx.body).toContain('data-country="JP"');
    expect(sharedFx.body).not.toContain('data-country="US"');
    const japanFx = storedUsdExchangeQuotesForCountry(data.fx, 'JP')[0]!;
    expect(sharedFx.body).toContain(`${japanFx.base} → ${japanFx.quote}`);
    expect(sharedFx.body).toContain(japanFx.source_name);
    expect(sharedFx.body).toContain(formatShownDate(japanFx.observed_at));
    expect(sharedFx.body).toContain('quoted conversion, not a bank’s customer price');

    const combinedPath = countryListPath({ q: 'Japan', mortgage: '1', cost: '1', fx: '1' });
    expect(combinedPath).toBe('/countries?q=Japan&mortgage=1&cost=1&fx=1');
    const combinedPage = await app.inject({ url: combinedPath, headers: { host: 'pricemcp.test' } });
    expect(combinedPage.body).toContain(`data-share-url="${htmlShare(combinedPath)}"`);
    expect(combinedPage.body).toContain('showing only countries with a stored published mortgage rate, a stored cost-of-living figure, and a stored exchange rate against the US dollar that match “Japan”');
    const sharedCombined = await app.inject({ url: combinedPath });
    expect(sharedCombined.body).toContain('No countries with a stored published mortgage rate, a stored cost-of-living figure, and a stored exchange rate against the US dollar matched “Japan”');
    expect(sharedCombined.body).toContain('PriceMCP does not invent a missing rate, a missing cost-of-living figure, or a missing exchange rate.');
    expect(sharedCombined.body).not.toContain('data-country="JP"');
    expect(sharedCombined.body).not.toContain('Freddie Mac');

    const withoutQueryInContext = countryListPage(data, { mortgage: '1', cost: '1' }, { origin: 'http://pricemcp.test', path: '/countries' });
    expect(withoutQueryInContext).toContain(`data-share-url="${htmlShare(countryListPath({ mortgage: '1', cost: '1' }))}"`);
    expect(withoutQueryInContext).toContain('showing only countries with a stored published mortgage rate and a stored cost-of-living figure');
    expect(withoutQueryInContext).toContain('Each shown figure keeps its source, date, and what it measures.');
    expect(withoutQueryInContext).not.toContain('Bloomberg');
    await app.close();
  });

  it('shows which stored-figure filter a shared country-list link opened', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const formatShownDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

    expect(selectedCountryListFilterText(false, false, false)).toBe('');
    expect(selectedCountryListFilterText(true, false, false)).toBe('This shared country-list link opened with this filter selected: Show only countries with a stored published mortgage rate. Each shown figure keeps its source, date, and what it measures.');
    expect(selectedCountryListFilterText(true, true, true)).toContain('these filters selected');

    const unfiltered = await app.inject({ url: '/countries' });
    expect(unfiltered.statusCode).toBe(200);
    expect(unfiltered.body).not.toContain('This shared country-list link opened with this filter selected');
    expect(unfiltered.body).not.toContain('This shared country-list link opened with these filters selected');
    expect(unfiltered.body).not.toContain('id="selected-filter"');
    expect(unfiltered.body).not.toContain('data-filter-selected="1"');
    expect(unfiltered.body).toContain('<title>Countries — PriceMCP</title>');

    const searched = await app.inject({ url: '/countries?q=Japan' });
    expect(searched.statusCode).toBe(200);
    expect(searched.body).not.toContain('id="selected-filter"');
    expect(searched.body).not.toContain('data-filter-selected="1"');

    const sharedMortgage = await app.inject({ url: countryListPath({ mortgage: '1' }) });
    expect(sharedMortgage.statusCode).toBe(200);
    expect(sharedMortgage.body).toContain('<title>Countries — selected filter — PriceMCP</title>');
    expect(sharedMortgage.body).toContain('id="selected-filter"');
    expect(sharedMortgage.body).toContain(selectedCountryListFilterText(true, false, false));
    expect(sharedMortgage.body).toContain('data-filter="mortgage" data-filter-selected="1"');
    expect(sharedMortgage.body).toContain('name="mortgage" value="1" checked');
    expect(sharedMortgage.body).toContain('Selected');
    expect(sharedMortgage.body).not.toContain('data-filter="fx" data-filter-selected="1"');
    expect(sharedMortgage.body).not.toContain('data-filter="cost" data-filter-selected="1"');
    expect(sharedMortgage.body).toContain('data-country="US"');
    expect(sharedMortgage.body).not.toContain('data-country="JP"');
    const usMortgage = storedMortgageQuotesForCountry(data.mortgages, 'US')[0]!;
    expect(sharedMortgage.body).toContain(usMortgage.product);
    expect(sharedMortgage.body).toContain(usMortgage.source_name);
    expect(sharedMortgage.body).toContain(formatShownDate(usMortgage.observed_at));
    expect(sharedMortgage.body).toContain(usMortgage.measure);
    expect(sharedMortgage.body).toContain('lender survey');
    expect(sharedMortgage.body).toContain('not a central-bank policy rate');
    expect(sharedMortgage.body).toContain("getElementById('selected-filter')");

    const sharedFx = await app.inject({ url: countryListPath({ fx: '1' }) });
    expect(sharedFx.body).toContain(selectedCountryListFilterText(false, false, true));
    expect(sharedFx.body).toContain('data-filter="fx" data-filter-selected="1"');
    expect(sharedFx.body).toContain('name="fx" value="1" checked');
    expect(sharedFx.body).not.toContain('data-filter="mortgage" data-filter-selected="1"');
    expect(sharedFx.body).toContain('data-country="JP"');
    expect(sharedFx.body).not.toContain('data-country="US"');
    const japanFx = storedUsdExchangeQuotesForCountry(data.fx, 'JP')[0]!;
    expect(sharedFx.body).toContain(`${japanFx.base} → ${japanFx.quote}`);
    expect(sharedFx.body).toContain(japanFx.source_name);
    expect(sharedFx.body).toContain(formatShownDate(japanFx.observed_at));
    expect(sharedFx.body).toContain('quoted conversion, not a bank’s customer price');

    const sharedCost = await app.inject({ url: countryListPath({ cost: '1' }) });
    expect(sharedCost.body).toContain(selectedCountryListFilterText(false, true, false));
    expect(sharedCost.body).toContain('data-filter="cost" data-filter-selected="1"');
    expect(sharedCost.body).toContain('name="cost" value="1" checked');
    expect(sharedCost.body).not.toContain('data-filter="mortgage" data-filter-selected="1"');
    expect(sharedCost.body).toContain('data-country="JP"');
    expect(sharedCost.body).not.toContain('data-country="SS"');
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    expect(sharedCost.body).toContain(`Measure used: ${japanCost.measure}`);
    expect(sharedCost.body).toContain(`Year used: ${japanCost.period}`);
    expect(sharedCost.body).toContain(japanCost.source_name);
    expect(sharedCost.body).toContain(formatShownDate(japanCost.observed_at));
    expect(sharedCost.body).toContain('not a precise personal budget');

    const sharedCombined = await app.inject({ url: countryListPath({ mortgage: '1', cost: '1', fx: '1' }) });
    expect(sharedCombined.body).toContain(selectedCountryListFilterText(true, true, true));
    expect(sharedCombined.body).toContain('data-filter="mortgage" data-filter-selected="1"');
    expect(sharedCombined.body).toContain('data-filter="fx" data-filter-selected="1"');
    expect(sharedCombined.body).toContain('data-filter="cost" data-filter-selected="1"');
    expect(sharedCombined.body).toContain('Each shown figure keeps its source, date, and what it measures.');

    const emptyShared = await app.inject({ url: countryListPath({ q: 'Japan', mortgage: '1' }) });
    expect(emptyShared.body).toContain(selectedCountryListFilterText(true, false, false));
    expect(emptyShared.body).toContain('data-filter="mortgage" data-filter-selected="1"');
    expect(emptyShared.body).toContain('No countries with a stored published mortgage rate matched “Japan”');
    expect(emptyShared.body).toContain('PriceMCP does not invent a missing rate');
    expect(emptyShared.body).not.toContain('data-country="JP"');
    expect(emptyShared.body).not.toContain('Freddie Mac');
    expect(emptyShared.body).not.toContain('Bloomberg');
    await app.close();
  });

  it('lets someone clear a stored-figure filter opened from a shared country-list link', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const catalog = knownCountries(data);
    const formatShownDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const clearPath = countryListClearFilterPath();
    expect(clearPath).toBe('/countries');
    expect(clearCountryListFilterText(false, false, false)).toBe('');
    expect(clearCountryListFilterText(true, false, false)).toBe('Clear this filter and show every country');
    expect(clearCountryListFilterText(true, true, true)).toBe('Clear these filters and show every country');

    const unfiltered = await app.inject({ url: '/countries' });
    expect(unfiltered.statusCode).toBe(200);
    expect(unfiltered.body).not.toContain('id="clear-filter"');
    expect(unfiltered.body).not.toContain('Clear this filter and show every country');
    expect(unfiltered.body).not.toContain('Clear these filters and show every country');

    const searched = await app.inject({ url: '/countries?q=Japan' });
    expect(searched.statusCode).toBe(200);
    expect(searched.body).not.toContain('id="clear-filter"');

    const sharedMortgage = await app.inject({ url: countryListPath({ mortgage: '1' }) });
    expect(sharedMortgage.statusCode).toBe(200);
    expect(sharedMortgage.body).toContain(selectedCountryListFilterText(true, false, false));
    expect(sharedMortgage.body).toContain('id="clear-filter"');
    expect(sharedMortgage.body).toContain(`href="${clearPath}"`);
    expect(sharedMortgage.body).toContain(clearCountryListFilterText(true, false, false));
    expect(sharedMortgage.body).toContain('data-country="US"');
    expect(sharedMortgage.body).not.toContain('data-country="JP"');
    expect(sharedMortgage.body).toContain('If a filter is selected, you can clear it and see every country again.');

    const clearedMortgage = await app.inject({ url: clearPath });
    expect(clearedMortgage.statusCode).toBe(200);
    expect(clearedMortgage.body).not.toContain('id="clear-filter"');
    expect(clearedMortgage.body).not.toContain('id="selected-filter"');
    expect(clearedMortgage.body).toContain('data-country="US"');
    expect(clearedMortgage.body).toContain('data-country="JP"');
    expect(clearedMortgage.body).toContain('data-country="SS"');
    expect(clearedMortgage.body).toContain(missingPublishedMortgageRateText('Japan'));
    expect(clearedMortgage.body).toContain(missingStoredCostOfLivingFigureText('South Sudan'));
    expect(clearedMortgage.body).toContain(missingStoredExchangeRateText('United States'));
    for (const country of catalog) {
      expect(clearedMortgage.body).toContain(`data-country="${country.code}"`);
    }
    const usMortgage = storedMortgageQuotesForCountry(data.mortgages, 'US')[0]!;
    expect(clearedMortgage.body).toContain(usMortgage.product);
    expect(clearedMortgage.body).toContain(usMortgage.source_name);
    expect(clearedMortgage.body).toContain(formatShownDate(usMortgage.observed_at));
    expect(clearedMortgage.body).toContain(usMortgage.measure);
    expect(clearedMortgage.body).toContain('lender survey');
    expect(clearedMortgage.body).toContain('not a central-bank policy rate');
    const japanFx = storedUsdExchangeQuotesForCountry(data.fx, 'JP')[0]!;
    expect(clearedMortgage.body).toContain(`${japanFx.base} → ${japanFx.quote}`);
    expect(clearedMortgage.body).toContain(japanFx.source_name);
    expect(clearedMortgage.body).toContain(formatShownDate(japanFx.observed_at));
    expect(clearedMortgage.body).toContain('quoted conversion, not a bank’s customer price');
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    expect(clearedMortgage.body).toContain(`Measure used: ${japanCost.measure}`);
    expect(clearedMortgage.body).toContain(`Year used: ${japanCost.period}`);
    expect(clearedMortgage.body).toContain(japanCost.source_name);
    expect(clearedMortgage.body).toContain(formatShownDate(japanCost.observed_at));
    expect(clearedMortgage.body).toContain('not a precise personal budget');
    expect(clearedMortgage.body).toContain('without ranking one above another');
    expect(clearedMortgage.body).toContain('not personal financial advice');
    expect(clearedMortgage.body).not.toContain('Bloomberg');

    const sharedFx = await app.inject({ url: countryListPath({ fx: '1' }) });
    expect(sharedFx.body).toContain(clearCountryListFilterText(false, false, true));
    expect(sharedFx.body).toContain(`id="clear-filter" href="${clearPath}"`);
    expect(sharedFx.body).toContain('data-country="JP"');
    expect(sharedFx.body).not.toContain('data-country="US"');
    expect(sharedFx.body).toContain(japanFx.source_name);
    expect(sharedFx.body).toContain(formatShownDate(japanFx.observed_at));

    const sharedCost = await app.inject({ url: countryListPath({ cost: '1' }) });
    expect(sharedCost.body).toContain(clearCountryListFilterText(false, true, false));
    expect(sharedCost.body).toContain('data-country="JP"');
    expect(sharedCost.body).not.toContain('data-country="SS"');
    expect(sharedCost.body).toContain(`Measure used: ${japanCost.measure}`);
    expect(sharedCost.body).toContain(`Year used: ${japanCost.period}`);
    expect(sharedCost.body).toContain(japanCost.source_name);

    const sharedCombined = await app.inject({ url: countryListPath({ mortgage: '1', cost: '1', fx: '1' }) });
    expect(sharedCombined.body).toContain(clearCountryListFilterText(true, true, true));
    expect(sharedCombined.body).toContain('id="clear-filter"');
    expect(sharedCombined.body).toContain(`href="${clearPath}"`);
    expect(sharedCombined.body).toContain('Each shown figure keeps its source, date, and what it measures.');

    const emptyShared = await app.inject({ url: countryListPath({ q: 'Japan', mortgage: '1' }) });
    expect(emptyShared.body).toContain(clearCountryListFilterText(true, false, false));
    expect(emptyShared.body).toContain(`href="${clearPath}"`);
    expect(emptyShared.body).toContain('No countries with a stored published mortgage rate matched “Japan”');
    expect(emptyShared.body).toContain('PriceMCP does not invent a missing rate');
    expect(emptyShared.body).not.toContain('data-country="JP"');
    expect(emptyShared.body).not.toContain('Freddie Mac');

    const clearedEmpty = await app.inject({ url: clearPath });
    expect(clearedEmpty.body).toContain('data-country="JP"');
    expect(clearedEmpty.body).toContain(missingPublishedMortgageRateText('Japan'));
    expect(clearedEmpty.body).toContain(usMortgage.source_name);
    expect(clearedEmpty.body).toContain(formatShownDate(usMortgage.observed_at));
    expect(clearedEmpty.body).not.toContain('Bloomberg');
    await app.close();
  });

  it('says plainly when a shared country-list filter matches no countries, and lets the visitor clear it', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const catalog = knownCountries(data);
    const formatShownDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const clearPath = countryListClearFilterPath();

    expect(sharedCountryListFilterNoneMatchText(false, false, false, 'Japan')).toBe('');
    expect(sharedCountryListFilterNoneMatchText(true, false, false, 'Japan')).toBe('This shared country-list link keeps a filter that matches no countries. No countries with a stored published mortgage rate matched “Japan”. PriceMCP does not invent a missing rate. You can clear this filter and show every country.');
    expect(sharedCountryListFilterNoneMatchText(true, true, true, 'Japan')).toBe('This shared country-list link keeps filters that match no countries. No countries with a stored published mortgage rate, a stored cost-of-living figure, and a stored exchange rate against the US dollar matched “Japan”. PriceMCP does not invent a missing rate, a missing cost-of-living figure, or a missing exchange rate. You can clear these filters and show every country.');
    expect(sharedCountryListFilterNoneMatchText(false, true, false)).toContain('No countries with a stored cost-of-living figure match this filter.');

    const unfiltered = await app.inject({ url: '/countries' });
    expect(unfiltered.statusCode).toBe(200);
    expect(unfiltered.body).not.toContain('id="shared-filter-none"');
    expect(unfiltered.body).not.toContain('This shared country-list link keeps a filter that matches no countries');

    const matchingShared = await app.inject({ url: countryListPath({ mortgage: '1' }) });
    expect(matchingShared.statusCode).toBe(200);
    expect(matchingShared.body).not.toContain('id="shared-filter-none"');
    expect(matchingShared.body).not.toContain('This shared country-list link keeps a filter that matches no countries');
    expect(matchingShared.body).toContain('data-country="US"');
    expect(matchingShared.body).toContain('<title>Countries — selected filter — PriceMCP</title>');

    const searchedOnly = await app.inject({ url: '/countries?q=Narnia' });
    expect(searchedOnly.body).toContain('No countries matched “Narnia”');
    expect(searchedOnly.body).not.toContain('id="shared-filter-none"');

    const emptyMortgage = await app.inject({ url: countryListPath({ q: 'Japan', mortgage: '1' }), headers: { host: 'pricemcp.test' } });
    expect(emptyMortgage.statusCode).toBe(200);
    expect(emptyMortgage.body).toContain('<title>Countries — no matching countries — PriceMCP</title>');
    expect(emptyMortgage.body).toContain('id="shared-filter-none"');
    expect(emptyMortgage.body).toContain(sharedCountryListFilterNoneMatchText(true, false, false, 'Japan'));
    expect(emptyMortgage.body).toContain('This shared country-list link keeps a filter that matches no countries');
    expect(emptyMortgage.body).toContain('No countries match this shared country-list filter');
    expect(emptyMortgage.body).toContain('No countries with a stored published mortgage rate matched “Japan”');
    expect(emptyMortgage.body).toContain('PriceMCP does not invent a missing rate');
    expect(emptyMortgage.body).toContain('id="clear-filter"');
    expect(emptyMortgage.body).toContain(`href="${clearPath}"`);
    expect(emptyMortgage.body).toContain(clearCountryListFilterText(true, false, false));
    expect(emptyMortgage.body).toContain('You can clear this filter and show every country.');
    expect(emptyMortgage.body).toContain(selectedCountryListFilterText(true, false, false));
    expect(emptyMortgage.body).not.toContain('data-country="JP"');
    expect(emptyMortgage.body).not.toContain('data-country="US"');
    expect(emptyMortgage.body).not.toContain('Freddie Mac');
    expect(emptyMortgage.body).not.toMatch(/policy rate[^<]{0,40}\d+\.\d+%/i);
    expect(emptyMortgage.body).toContain('If a shared country-list link keeps a filter that matches no countries, PriceMCP says that none match, and you can clear the filter.');
    expect(emptyMortgage.body).toContain("getElementById('shared-filter-none')");
    expect(emptyMortgage.body).not.toContain('Bloomberg');

    const emptyCost = await app.inject({ url: countryListPath({ q: 'South Sudan', cost: '1' }) });
    expect(emptyCost.body).toContain(sharedCountryListFilterNoneMatchText(false, true, false, 'South Sudan'));
    expect(emptyCost.body).toContain('No countries with a stored cost-of-living figure matched “South Sudan”');
    expect(emptyCost.body).toContain('PriceMCP does not invent a missing figure');
    expect(emptyCost.body).toContain('id="clear-filter"');
    expect(emptyCost.body).not.toContain('data-country="SS"');
    expect(emptyCost.body).not.toContain('World Bank');

    const emptyFx = await app.inject({ url: countryListPath({ q: 'Argentina', fx: '1' }) });
    expect(emptyFx.body).toContain(sharedCountryListFilterNoneMatchText(false, false, true, 'Argentina'));
    expect(emptyFx.body).toContain('No countries with a stored exchange rate against the US dollar matched “Argentina”');
    expect(emptyFx.body).toContain('PriceMCP does not invent a missing exchange rate');
    expect(emptyFx.body).toContain('id="clear-filter"');
    expect(emptyFx.body).not.toContain('data-country="AR"');

    const emptyCombined = await app.inject({ url: countryListPath({ q: 'Japan', mortgage: '1', cost: '1', fx: '1' }) });
    expect(emptyCombined.body).toContain(sharedCountryListFilterNoneMatchText(true, true, true, 'Japan'));
    expect(emptyCombined.body).toContain('This shared country-list link keeps filters that match no countries');
    expect(emptyCombined.body).toContain('No countries match these shared country-list filters');
    expect(emptyCombined.body).toContain('PriceMCP does not invent a missing rate, a missing cost-of-living figure, or a missing exchange rate.');
    expect(emptyCombined.body).toContain(clearCountryListFilterText(true, true, true));
    expect(emptyCombined.body).not.toContain('data-country="JP"');
    expect(emptyCombined.body).not.toContain('Freddie Mac');

    const cleared = await app.inject({ url: clearPath });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.body).not.toContain('id="shared-filter-none"');
    expect(cleared.body).toContain('data-country="JP"');
    expect(cleared.body).toContain(missingPublishedMortgageRateText('Japan'));
    expect(cleared.body).toContain(missingStoredCostOfLivingFigureText('South Sudan'));
    expect(cleared.body).toContain(missingStoredExchangeRateText('Argentina'));
    for (const country of catalog) {
      expect(cleared.body).toContain(`data-country="${country.code}"`);
    }
    const usMortgage = storedMortgageQuotesForCountry(data.mortgages, 'US')[0]!;
    expect(cleared.body).toContain(usMortgage.product);
    expect(cleared.body).toContain(usMortgage.source_name);
    expect(cleared.body).toContain(formatShownDate(usMortgage.observed_at));
    expect(cleared.body).toContain(usMortgage.measure);
    expect(cleared.body).toContain('lender survey');
    expect(cleared.body).toContain('not a central-bank policy rate');
    const japanFx = storedUsdExchangeQuotesForCountry(data.fx, 'JP')[0]!;
    expect(cleared.body).toContain(`${japanFx.base} → ${japanFx.quote}`);
    expect(cleared.body).toContain(japanFx.source_name);
    expect(cleared.body).toContain(formatShownDate(japanFx.observed_at));
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    expect(cleared.body).toContain(`Measure used: ${japanCost.measure}`);
    expect(cleared.body).toContain(`Year used: ${japanCost.period}`);
    expect(cleared.body).toContain(japanCost.source_name);
    expect(cleared.body).toContain('not a precise personal budget');
    expect(cleared.body).toContain('without ranking one above another');
    expect(cleared.body).toContain('not personal financial advice');
    expect(cleared.body).not.toContain('Bloomberg');
    await app.close();
  });

  it('shows how many countries match a shared stored-figure country-list filter', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const catalog = knownCountries(data);
    const formatShownDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const matchingCount = (query: { q?: string; mortgage?: boolean; cost?: boolean; fx?: boolean }) => {
      const withMortgage = countriesWithStoredMortgageRates(data.mortgages);
      const withCost = countriesWithStoredCostOfLivingFigures(data.costOfLiving);
      const withFx = countriesWithStoredUsdExchangeRates(data);
      const q = String(query.q ?? '').trim().toLowerCase();
      return catalog.filter((country) => {
        if (query.mortgage && !withMortgage.has(country.code)) return false;
        if (query.cost && !withCost.has(country.code)) return false;
        if (query.fx && !withFx.has(country.code)) return false;
        if (!q) return true;
        return `${country.code} ${country.name}`.toLowerCase().includes(q);
      }).length;
    };

    expect(sharedCountryListFilterMatchCountText(false, false, false, 4)).toBe('');
    expect(sharedCountryListFilterMatchCountText(true, false, false, 0)).toBe('');
    expect(sharedCountryListFilterMatchCountText(true, false, false, 1)).toBe('1 country matches this shared country-list filter. Showing only countries with a stored published mortgage rate. Each shown figure keeps its source, date, and what it measures.');
    expect(sharedCountryListFilterMatchCountText(true, true, true, 3, 'Germany')).toBe('3 countries match these shared country-list filters. Showing only countries with a stored published mortgage rate, a stored cost-of-living figure, and a stored exchange rate against the US dollar that match “Germany”. Each shown figure keeps its source, date, and what it measures.');

    const unfiltered = await app.inject({ url: '/countries' });
    expect(unfiltered.statusCode).toBe(200);
    expect(unfiltered.body).not.toContain('id="shared-filter-count"');
    expect(unfiltered.body).not.toContain('countries match this shared country-list filter');
    expect(unfiltered.body).not.toContain('country matches this shared country-list filter');

    const searchedOnly = await app.inject({ url: '/countries?q=Japan' });
    expect(searchedOnly.statusCode).toBe(200);
    expect(searchedOnly.body).not.toContain('id="shared-filter-count"');

    const mortgageCount = matchingCount({ mortgage: true });
    expect(mortgageCount).toBeGreaterThan(1);
    const sharedMortgage = await app.inject({ url: countryListPath({ mortgage: '1' }), headers: { host: 'pricemcp.test' } });
    expect(sharedMortgage.statusCode).toBe(200);
    expect(sharedMortgage.body).toContain('id="shared-filter-count"');
    expect(sharedMortgage.body).toContain(`data-match-count="${mortgageCount}"`);
    expect(sharedMortgage.body).toContain(sharedCountryListFilterMatchCountText(true, false, false, mortgageCount));
    expect(sharedMortgage.body).toContain(`${mortgageCount} countries match this shared country-list filter`);
    expect(sharedMortgage.body).toContain('If a shared country-list link keeps a filter that matches countries, PriceMCP shows how many countries match.');
    expect(sharedMortgage.body).toContain(selectedCountryListFilterText(true, false, false));
    expect(sharedMortgage.body).toContain('data-country="US"');
    expect(sharedMortgage.body).not.toContain('data-country="JP"');
    expect(sharedMortgage.body).not.toContain('id="shared-filter-none"');
    const usMortgage = storedMortgageQuotesForCountry(data.mortgages, 'US')[0]!;
    expect(sharedMortgage.body).toContain(usMortgage.product);
    expect(sharedMortgage.body).toContain(usMortgage.source_name);
    expect(sharedMortgage.body).toContain(formatShownDate(usMortgage.observed_at));
    expect(sharedMortgage.body).toContain(usMortgage.measure);
    expect(sharedMortgage.body).toContain('lender survey');
    expect(sharedMortgage.body).toContain('not a central-bank policy rate');
    expect(sharedMortgage.body).not.toMatch(/policy rate[^<]{0,40}\d+\.\d+%/i);
    expect(sharedMortgage.body).not.toContain('Bloomberg');

    const fxCount = matchingCount({ fx: true });
    expect(fxCount).toBeGreaterThan(1);
    const sharedFx = await app.inject({ url: countryListPath({ fx: '1' }) });
    expect(sharedFx.body).toContain(sharedCountryListFilterMatchCountText(false, false, true, fxCount));
    expect(sharedFx.body).toContain(`data-match-count="${fxCount}"`);
    expect(sharedFx.body).toContain('data-country="JP"');
    expect(sharedFx.body).not.toContain('data-country="US"');
    const japanFx = storedUsdExchangeQuotesForCountry(data.fx, 'JP')[0]!;
    expect(sharedFx.body).toContain(`${japanFx.base} → ${japanFx.quote}`);
    expect(sharedFx.body).toContain(japanFx.source_name);
    expect(sharedFx.body).toContain(formatShownDate(japanFx.observed_at));
    expect(sharedFx.body).toContain('quoted conversion, not a bank’s customer price');

    const costCount = matchingCount({ cost: true });
    expect(costCount).toBeGreaterThan(1);
    const sharedCost = await app.inject({ url: countryListPath({ cost: '1' }) });
    expect(sharedCost.body).toContain(sharedCountryListFilterMatchCountText(false, true, false, costCount));
    expect(sharedCost.body).toContain(`data-match-count="${costCount}"`);
    expect(sharedCost.body).toContain('data-country="JP"');
    expect(sharedCost.body).not.toContain('data-country="SS"');
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    expect(sharedCost.body).toContain(`Measure used: ${japanCost.measure}`);
    expect(sharedCost.body).toContain(`Year used: ${japanCost.period}`);
    expect(sharedCost.body).toContain(japanCost.source_name);
    expect(sharedCost.body).toContain(formatShownDate(japanCost.observed_at));
    expect(sharedCost.body).toContain('not a precise personal budget');

    const combinedCount = matchingCount({ mortgage: true, cost: true, fx: true });
    expect(combinedCount).toBeGreaterThan(0);
    const sharedCombined = await app.inject({ url: countryListPath({ mortgage: '1', cost: '1', fx: '1' }) });
    expect(sharedCombined.body).toContain(sharedCountryListFilterMatchCountText(true, true, true, combinedCount));
    expect(sharedCombined.body).toContain(`data-match-count="${combinedCount}"`);
    expect(sharedCombined.body).toContain(combinedCount === 1 ? '1 country matches these shared country-list filters' : `${combinedCount} countries match these shared country-list filters`);
    expect(sharedCombined.body).toContain('Each shown figure keeps its source, date, and what it measures.');

    const japanCostCount = matchingCount({ q: 'Japan', cost: true });
    expect(japanCostCount).toBe(1);
    const sharedJapanCost = await app.inject({ url: countryListPath({ q: 'Japan', cost: '1' }) });
    expect(sharedJapanCost.body).toContain(sharedCountryListFilterMatchCountText(false, true, false, 1, 'Japan'));
    expect(sharedJapanCost.body).toContain('1 country matches this shared country-list filter');
    expect(sharedJapanCost.body).toContain('data-country="JP"');
    expect(sharedJapanCost.body).toContain(`Measure used: ${japanCost.measure}`);
    expect(sharedJapanCost.body).toContain(`Year used: ${japanCost.period}`);
    expect(sharedJapanCost.body).toContain(japanCost.source_name);
    expect(sharedJapanCost.body).toContain(formatShownDate(japanCost.observed_at));

    const emptyShared = await app.inject({ url: countryListPath({ q: 'Japan', mortgage: '1' }) });
    expect(emptyShared.body).not.toContain('id="shared-filter-count"');
    expect(emptyShared.body).toContain('id="shared-filter-none"');
    expect(emptyShared.body).toContain('No countries match this shared country-list filter');
    expect(emptyShared.body).toContain('PriceMCP does not invent a missing rate');
    expect(emptyShared.body).not.toContain('data-country="JP"');
    expect(emptyShared.body).not.toContain('Freddie Mac');

    const rendered = countryListPage(data, { mortgage: '1' });
    expect(rendered).toContain(sharedCountryListFilterMatchCountText(true, false, false, mortgageCount));
    expect(rendered).toContain('Each shown figure keeps its source, date, and what it measures.');
    await app.close();
  });
});
