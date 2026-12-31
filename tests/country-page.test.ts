import { describe, expect, it } from 'vitest';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';
import { loadCostOfLivingSnapshot } from '../src/cost-of-living-snapshot.js';
import { loadFxSnapshot } from '../src/fx-snapshot.js';
import { loadInflationSnapshot } from '../src/inflation-snapshot.js';
import { loadMortgageSnapshot } from '../src/mortgage-snapshot.js';
import { compareSharePath, storedCostQuotesForCountry, storedInflationQuotesForCountry, storedMortgageQuotesForCountry } from '../src/compare.js';
import { countryComparePath, countryConvertPath, countryCurrencyComparePath, countryFiguresPlainText, countryPage, missingStoredCostOfLivingFigureText, missingStoredInflationFigureText, missingStoredPurchasingPowerFigureText, resolveCountry, usdExchangeQuotesForCurrency } from '../src/country-page.js';
import { formatMoney, latestStoredQuotesForPair } from '../src/currency-convert.js';
import { FAVORITES_STORAGE_KEY, favoritesClientScript } from '../src/favorites.js';
import { ratePath } from '../src/rate-history.js';
import { costOfLivingQuotes, inflationQuotes, mortgageQuotes } from '../src/rates.js';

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

describe('country rates page', () => {
  it('shows one country’s official mortgage, dollar exchange rate, inflation, cost of living, and dollar worth together', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const usMortgage = mortgageQuotes(data.mortgages).find((quote) => quote.country === 'US' && quote.term_months === 360)!;
    const usInflation = inflationQuotes(data.inflation).find((quote) => quote.country === 'US' && quote.source === 'oecd')!;
    const usCost = costOfLivingQuotes(data.costOfLiving).find((quote) => quote.country === 'US' && quote.source === 'world-bank')!;
    const page = await app.inject({ url: '/country/US', headers: { host: 'pricemcp.test' } });

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('United States');
    expect(page.body).toContain('Mortgage rates');
    expect(page.body).toContain('Exchange rate against the US dollar');
    expect(page.body).toContain('Inflation');
    expect(page.body).toContain('Cost of living');
    expect(page.body).toContain('What one US dollar is worth here');
    expect(page.body).toContain(usMortgage.product);
    expect(page.body).toContain('lender survey');
    expect(page.body).toContain('fixed');
    expect(page.body).toContain('not central-bank policy rates');
    expect(page.body).toContain(usMortgage.source_name);
    expect(page.body).toContain(usInflation.measure);
    expect(page.body).toContain('year over year');
    expect(page.body).toContain(usInflation.source_name);
    expect(page.body).toContain(usCost.measure);
    expect(page.body).toContain(`year ${usCost.period}`);
    expect(page.body).toContain(usCost.source_name);
    expect(page.body).toContain('What 1 US dollar is worth here');
    expect(page.body).toContain('$1.00');
    expect(page.body).toContain('not a precise personal budget');
    expect(page.body).toContain('uses the US dollar');
    expect(page.body).toContain('PriceMCP does not invent one');
    expect(page.body).toContain('not personal financial advice');
    expect(page.body).toContain('Skip to content');
    expect(page.body).toContain('Share this country page');
    expect(page.body).toContain('/rates/mortgage/freddie-mac/US/30-year-fixed-rate-mortgage');
    expect(page.body).not.toContain('Bloomberg');
    await app.close();
  });

  it('keeps source, date, and labels on Japan’s figures and says when a mortgage rate is missing', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const japanInflation = inflationQuotes(data.inflation).find((quote) => quote.country === 'JP' && quote.source === 'oecd')!;
    const japanCost = costOfLivingQuotes(data.costOfLiving).find((quote) => quote.country === 'JP' && quote.source === 'world-bank')!;
    const japanFx = usdExchangeQuotesForCurrency(data.fx, 'JPY');
    expect(japanFx.length).toBeGreaterThan(0);
    const page = await app.inject({ url: '/country/JP' });

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Japan');
    expect(page.body).toContain('No stored official mortgage rate is available for Japan');
    expect(page.body).toContain('PriceMCP does not invent a missing figure');
    expect(page.body).toContain('USD → JPY');
    expect(page.body).toContain(japanFx[0]!.source_name);
    expect(page.body).toContain('quoted conversion, not a bank’s customer price');
    expect(page.body).toContain(japanInflation.measure);
    expect(page.body).toContain('year over year');
    expect(page.body).toContain(japanInflation.source_name);
    expect(page.body).toContain(japanCost.measure);
    expect(page.body).toContain(`year ${japanCost.period}`);
    expect(page.body).toContain(japanCost.source_name);
    const worth = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(japanCost.usd_purchasing_power);
    expect(page.body).toContain(worth);
    expect(page.body).toContain('not a currency conversion');
    expect(page.body).not.toContain('Freddie Mac');
    await app.close();
  });

  it('labels German mortgage figures and lists stored euro quotes against the US dollar without inventing a cross rate', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const german = mortgageQuotes(data.mortgages).filter((quote) => quote.country === 'DE');
    expect(german.length).toBeGreaterThan(0);
    const euroQuotes = usdExchangeQuotesForCurrency(data.fx, 'EUR');
    expect(euroQuotes.length).toBeGreaterThan(0);
    const page = await app.inject({ url: '/country/DE' });

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Germany');
    expect(page.body).toContain('national average');
    expect(page.body).toContain(german[0]!.product);
    expect(page.body).toContain(german[0]!.source_name);
    expect(page.body).toMatch(/fixed|variable|mixed fixed and variable/);
    for (const quote of euroQuotes) {
      expect(page.body).toContain(`${quote.base} → ${quote.quote}`);
      expect(page.body).toContain(quote.source_name);
    }
    expect(page.body).toContain('without ranking one above another');
    await app.close();
  });

  it('says when a stored US dollar exchange rate is missing instead of inventing a cross rate', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    expect(usdExchangeQuotesForCurrency(data.fx, 'ARS')).toEqual([]);
    const page = await app.inject({ url: '/country/AR' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Argentina');
    expect(page.body).toContain('No stored official exchange-rate quote against the US dollar is available for Argentina');
    expect(page.body).toContain('does not invent a missing rate or a cross rate');
    expect(page.body).toContain('No stored official mortgage rate is available for Argentina');
    await app.close();
  });

  it('opens a country by name and returns a clear missing page for an unknown country', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    expect(resolveCountry(data, 'Japan')?.code).toBe('JP');
    expect(resolveCountry(data, 'UK')?.code).toBe('GB');
    expect(countryPage(data, 'Narnia')).toBeNull();

    const named = await app.inject({ url: '/country/Japan' });
    expect(named.statusCode).toBe(200);
    expect(named.body).toContain('Japan');
    expect(named.body).toContain('rel="canonical"');
    expect(named.body).toContain('/country/JP');

    const missing = await app.inject({ url: '/country/Narnia' });
    expect(missing.statusCode).toBe(404);
    expect(missing.body).toContain('That country is not in the current snapshots');
    expect(missing.body).toContain('does not invent a missing rate');
    expect(missing.body).not.toContain('USD → JPY');
    await app.close();
  });

  it('lets people start a side-by-side comparison with that country already included', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    expect(countryComparePath('mortgages', 'us')).toBe('/compare?kind=mortgages&c1=US');
    expect(countryComparePath('inflation', 'JP')).toBe(compareSharePath('inflation', ['JP']));
    expect(countryCurrencyComparePath('jpy')).toBe('/compare?kind=currencies&base=USD&c1=JPY');

    const usPage = await app.inject({ url: '/country/US' });
    expect(usPage.statusCode).toBe(200);
    expect(usPage.body).toContain('Compare the United States with other countries');
    expect(usPage.body).toContain('already included');
    expect(usPage.body).toContain('href="/compare?kind=mortgages&amp;c1=US"');
    expect(usPage.body).toContain('<a href="/compare?kind=mortgages&amp;c1=US">Compare</a>');
    expect(usPage.body).toContain('href="/compare?kind=inflation&amp;c1=US"');
    expect(usPage.body).toContain('href="/compare?kind=cost&amp;c1=US"');
    expect(usPage.body).toContain('Compare mortgage rates');
    expect(usPage.body).toContain('Compare inflation');
    expect(usPage.body).toContain('Compare cost of living');
    expect(usPage.body).not.toContain('Compare US dollar against the US dollar');
    const usMortgage = storedMortgageQuotesForCountry(data.mortgages, 'US')[0]!;
    expect(usPage.body).toContain(usMortgage.source_name);
    expect(usPage.body).toContain(usMortgage.measure);
    expect(usPage.body).toContain(new Date(usMortgage.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    expect(usPage.body).toContain('lender survey');
    expect(usPage.body).toContain('not central-bank policy rates');
    const usInflation = storedInflationQuotesForCountry(data.inflation, 'US')[0]!;
    expect(usPage.body).toContain(usInflation.measure);
    expect(usPage.body).toContain('year over year');
    const usCost = storedCostQuotesForCountry(data.costOfLiving, 'US')[0]!;
    expect(usPage.body).toContain(usCost.measure);
    expect(usPage.body).toContain(`year ${usCost.period}`);
    expect(usPage.body).toContain('not a precise personal budget');

    const startedMortgages = await app.inject({ url: countryComparePath('mortgages', 'US') });
    expect(startedMortgages.statusCode).toBe(200);
    expect(startedMortgages.body).toContain('Compare mortgage rates across countries.');
    expect(startedMortgages.body).toContain('value="US" selected');
    expect(startedMortgages.body).toContain('data-code="US"');
    expect(startedMortgages.body).toContain('Choose at least two countries to compare side by side.');
    expect(startedMortgages.body).toContain(usMortgage.source_name);
    expect(startedMortgages.body).toContain(usMortgage.measure);
    expect(startedMortgages.body).toContain('lender survey');
    expect(startedMortgages.body).toContain('fixed');
    expect(startedMortgages.body).toContain('href="/country/US"');

    const japanPage = await app.inject({ url: '/country/JP' });
    expect(japanPage.statusCode).toBe(200);
    expect(japanPage.body).toContain('Compare Japan with other countries');
    expect(japanPage.body).toContain('href="/compare?kind=mortgages&amp;c1=JP"');
    expect(japanPage.body).toContain('<a href="/compare?kind=inflation&amp;c1=JP">Compare</a>');
    expect(japanPage.body).toContain('href="/compare?kind=inflation&amp;c1=JP"');
    expect(japanPage.body).toContain('href="/compare?kind=cost&amp;c1=JP"');
    expect(japanPage.body).toContain('href="/compare?kind=currencies&amp;base=USD&amp;c1=JPY"');
    expect(japanPage.body).toContain('Compare Japanese yen against the US dollar');
    const japanInflation = storedInflationQuotesForCountry(data.inflation, 'JP')[0]!;
    expect(japanPage.body).toContain(japanInflation.measure);
    expect(japanPage.body).toContain(japanInflation.source_name);
    expect(japanPage.body).toContain('year over year');
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    expect(japanPage.body).toContain(japanCost.measure);
    expect(japanPage.body).toContain(`year ${japanCost.period}`);

    const startedInflation = await app.inject({ url: countryComparePath('inflation', 'JP') });
    expect(startedInflation.statusCode).toBe(200);
    expect(startedInflation.body).toContain('Compare inflation across countries.');
    expect(startedInflation.body).toContain('value="JP" selected');
    expect(startedInflation.body).toContain('data-code="JP"');
    expect(startedInflation.body).toContain(japanInflation.measure);
    expect(startedInflation.body).toContain(japanInflation.source_name);
    expect(startedInflation.body).toContain('year over year');
    expect(startedInflation.body).toContain('Choose at least two countries to compare side by side.');

    const startedCost = await app.inject({ url: countryComparePath('cost', 'JP') });
    expect(startedCost.body).toContain('Compare cost of living across countries.');
    expect(startedCost.body).toContain('value="JP" selected');
    expect(startedCost.body).toContain(japanCost.measure);
    expect(startedCost.body).toContain(japanCost.period);
    expect(startedCost.body).toContain('not a precise personal budget');

    const startedMortgageMissing = await app.inject({ url: countryComparePath('mortgages', 'JP') });
    expect(startedMortgageMissing.body).toContain('No stored official mortgage rate is available for Japan');
    expect(startedMortgageMissing.body).toContain('PriceMCP does not invent missing rates');
    expect(startedMortgageMissing.body).toContain('data-code="JP"');
    expect(startedMortgageMissing.body).toContain('Japan');
    expect(startedMortgageMissing.body).toContain('Choose at least two countries to compare side by side.');

    const startedFx = await app.inject({ url: countryCurrencyComparePath('JPY') });
    expect(startedFx.body).toContain('Compare currencies side by side.');
    expect(startedFx.body).toContain('value="JPY" selected');
    expect(startedFx.body).toContain('1 USD =');
    const japanFx = usdExchangeQuotesForCurrency(data.fx, 'JPY');
    expect(japanFx.length).toBeGreaterThan(0);
    expect(startedFx.body).toContain(japanFx[0]!.source_name);

    const defaults = await app.inject({ url: '/compare' });
    expect(defaults.body).toContain('United States');
    expect(defaults.body).toContain('United Kingdom');
    expect(defaults.body).toContain('Canada');
    expect([...defaults.body.matchAll(/<article class="compare-card" data-code="([^"]+)"/g)].map((match) => match[1])).toEqual(['US', 'GB', 'CA']);

    const existing = await app.inject({ url: '/compare?kind=mortgages&c1=US&c2=GB&c3=CA' });
    expect([...existing.body.matchAll(/<article class="compare-card" data-code="([^"]+)"/g)].map((match) => match[1])).toEqual(['US', 'GB', 'CA']);
    expect(existing.body).toContain('These mortgage rates are not the same kind of figure.');
    expect(existing.body).toContain(usMortgage.source_name);
    await app.close();
  });

  it('shows the local currency name and code, and links to a stored official US dollar rate without inventing a missing one', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();

    const japanPage = await app.inject({ url: '/country/JP' });
    const japanFx = usdExchangeQuotesForCurrency(data.fx, 'JPY');
    expect(japanPage.statusCode).toBe(200);
    expect(japanPage.body).toContain('Local currency');
    expect(japanPage.body).toContain('Japan uses the');
    expect(japanPage.body).toContain('Japanese yen');
    expect(japanPage.body).toContain('(JPY)');
    expect(japanPage.body).toContain('href="#local-currency"');
    expect(japanFx.length).toBeGreaterThan(0);
    for (const quote of japanFx) {
      expect(japanPage.body).toContain(`href="${ratePath(quote)}"`);
      expect(japanPage.body).toContain(quote.source_name);
      const ratePage = await app.inject({ url: ratePath(quote) });
      expect(ratePage.statusCode).toBe(200);
      expect(ratePage.body).toContain(quote.source_name);
      expect(ratePage.body).toContain('quoted conversion, not a bank’s customer price');
    }
    expect(japanPage.body).toContain('without ranking one above another');
    expect(japanPage.body).toContain('quoted conversion, not a bank’s customer price');
    const japanInflation = storedInflationQuotesForCountry(data.inflation, 'JP')[0]!;
    expect(japanPage.body).toContain(japanInflation.measure);
    expect(japanPage.body).toContain('year over year');
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    expect(japanPage.body).toContain(japanCost.measure);
    expect(japanPage.body).toContain(`year ${japanCost.period}`);
    expect(japanPage.body).toContain('not a precise personal budget');

    const germanyPage = await app.inject({ url: '/country/DE' });
    const euroQuotes = usdExchangeQuotesForCurrency(data.fx, 'EUR');
    expect(germanyPage.statusCode).toBe(200);
    expect(germanyPage.body).toContain('Germany uses the');
    expect(germanyPage.body).toContain('euro');
    expect(germanyPage.body).toContain('(EUR)');
    expect(euroQuotes.length).toBeGreaterThan(1);
    for (const quote of euroQuotes) {
      expect(germanyPage.body).toContain(`href="${ratePath(quote)}"`);
      expect(germanyPage.body).toContain(quote.source_name);
    }
    const germanMortgage = storedMortgageQuotesForCountry(data.mortgages, 'DE')[0]!;
    expect(germanyPage.body).toContain(germanMortgage.source_name);
    expect(germanyPage.body).toContain('national average');
    expect(germanyPage.body).toContain('not central-bank policy rates');

    const usPage = await app.inject({ url: '/country/US' });
    expect(usPage.statusCode).toBe(200);
    expect(usPage.body).toContain('The United States uses the');
    expect(usPage.body).toContain('US dollar');
    expect(usPage.body).toContain('(USD)');
    expect(usPage.body).toContain('there is no stored official exchange-rate quote against the US dollar');
    expect(usPage.body).toContain('PriceMCP does not invent one');
    expect(usPage.body).not.toContain('href="/rates/fx/');
    const usMortgage = storedMortgageQuotesForCountry(data.mortgages, 'US')[0]!;
    expect(usPage.body).toContain(usMortgage.source_name);
    expect(usPage.body).toContain('lender survey');

    const argentinaPage = await app.inject({ url: '/country/AR' });
    expect(usdExchangeQuotesForCurrency(data.fx, 'ARS')).toEqual([]);
    expect(argentinaPage.statusCode).toBe(200);
    expect(argentinaPage.body).toContain('Argentina uses the');
    expect(argentinaPage.body).toContain('Argentine peso');
    expect(argentinaPage.body).toContain('(ARS)');
    expect(argentinaPage.body).toContain('No stored official exchange-rate quote against the US dollar is available for the Argentine peso (ARS)');
    expect(argentinaPage.body).toContain('PriceMCP does not invent a missing rate');
    expect(argentinaPage.body).not.toContain('href="/rates/fx/');
    expect(argentinaPage.body).not.toContain('USD → ARS');
    expect(argentinaPage.body).not.toContain('ARS → USD');
    await app.close();
  });

  it('lets people copy a country page’s published figures as plain text, including source, date, and what each figure measures', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const unescape = (value: string) => value
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    const copiedText = (html: string) => {
      const match = html.match(/<textarea[^>]*id="country-figures-text"[^>]*>([\s\S]*?)<\/textarea>/);
      return match ? unescape(match[1]!) : '';
    };

    const usText = countryFiguresPlainText(data, 'US');
    expect(usText).toBeTruthy();
    expect(countryFiguresPlainText(data, 'Narnia')).toBeNull();
    const usMortgage = storedMortgageQuotesForCountry(data.mortgages, 'US')[0]!;
    const usInflation = storedInflationQuotesForCountry(data.inflation, 'US')[0]!;
    const usCost = storedCostQuotesForCountry(data.costOfLiving, 'US')[0]!;
    expect(usText).toContain('United States — official published figures');
    expect(usText).toContain(usMortgage.product);
    expect(usText).toContain(usMortgage.measure);
    expect(usText).toContain('lender survey');
    expect(usText).toContain('fixed');
    expect(usText).toContain('not a central-bank policy rate');
    expect(usText).toContain(`Source: ${usMortgage.source_name}`);
    expect(usText).toContain(`Date: ${new Date(usMortgage.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`);
    expect(usText).toContain(usInflation.measure);
    expect(usText).toContain('year over year');
    expect(usText).toContain(`Source: ${usInflation.source_name}`);
    expect(usText).toContain(usCost.measure);
    expect(usText).toContain(`Year: ${usCost.period}`);
    expect(usText).toContain(`Source: ${usCost.source_name}`);
    expect(usText).toContain('What 1 US dollar is worth here');
    expect(usText).toContain('$1.00');
    expect(usText).toContain('not a precise personal budget');
    expect(usText).toContain('The United States uses the US dollar');
    expect(usText).toContain('PriceMCP does not invent one');
    expect(usText).toContain('not personal financial advice');
    expect(usText).not.toContain('Bloomberg');

    const usPage = await app.inject({ url: '/country/US' });
    expect(usPage.statusCode).toBe(200);
    expect(usPage.body).toContain('Copy these figures');
    expect(usPage.body).toContain('Copy figures');
    expect(usPage.body).toContain('href="#copy-figures"');
    expect(usPage.body).toContain('id="country-figures-text"');
    expect(usPage.body).toContain('aria-live="polite"');
    expect(usPage.body).toContain('data-copy-figures-button');
    expect(copiedText(usPage.body)).toBe(usText);
    expect(usPage.body).toContain(usMortgage.source_name);
    expect(usPage.body).toContain(usMortgage.measure);

    const japanText = countryFiguresPlainText(data, 'JP')!;
    const japanInflation = storedInflationQuotesForCountry(data.inflation, 'JP')[0]!;
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    const japanFx = usdExchangeQuotesForCurrency(data.fx, 'JPY');
    expect(japanFx.length).toBeGreaterThan(0);
    expect(japanText).toContain('Japan uses the Japanese yen (JPY).');
    expect(japanText).toContain('No stored official mortgage rate is available for Japan');
    expect(japanText).toContain('PriceMCP does not invent a missing figure');
    expect(japanText).toContain('USD → JPY');
    expect(japanText).toContain(`Source: ${japanFx[0]!.source_name}`);
    expect(japanText).toContain(`Date: ${new Date(japanFx[0]!.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`);
    expect(japanText).toContain('quoted conversion, not a bank’s customer price');
    expect(japanText).toContain(japanInflation.measure);
    expect(japanText).toContain('year over year');
    expect(japanText).toContain(`Source: ${japanInflation.source_name}`);
    expect(japanText).toContain(japanCost.measure);
    expect(japanText).toContain(`Year: ${japanCost.period}`);
    expect(japanText).toContain(`Source: ${japanCost.source_name}`);
    expect(japanText).not.toContain('Freddie Mac');
    expect(japanText).not.toMatch(/Rate: \d+\.\d+%/);

    const japanPage = await app.inject({ url: '/country/JP' });
    expect(japanPage.statusCode).toBe(200);
    expect(copiedText(japanPage.body)).toBe(japanText);
    expect(japanPage.body).toContain('No stored official mortgage rate is available for Japan');

    const argentinaText = countryFiguresPlainText(data, 'AR')!;
    expect(usdExchangeQuotesForCurrency(data.fx, 'ARS')).toEqual([]);
    expect(argentinaText).toContain('Argentina uses the Argentine peso (ARS).');
    expect(argentinaText).toContain('No stored official exchange-rate quote against the US dollar is available for Argentina (ARS)');
    expect(argentinaText).toContain('does not invent a missing rate or a cross rate');
    expect(argentinaText).toContain('No stored official mortgage rate is available for Argentina');
    expect(argentinaText).not.toContain('USD → ARS');
    expect(argentinaText).not.toContain('ARS → USD');

    const argentinaPage = await app.inject({ url: '/country/AR' });
    expect(argentinaPage.statusCode).toBe(200);
    expect(copiedText(argentinaPage.body)).toBe(argentinaText);

    const germanyText = countryFiguresPlainText(data, 'DE')!;
    const germanMortgage = storedMortgageQuotesForCountry(data.mortgages, 'DE')[0]!;
    const euroQuotes = usdExchangeQuotesForCurrency(data.fx, 'EUR');
    expect(germanyText).toContain('Germany uses the euro (EUR).');
    expect(germanyText).toContain('national average');
    expect(germanyText).toContain(germanMortgage.product);
    expect(germanyText).toContain(`Source: ${germanMortgage.source_name}`);
    expect(germanyText).toContain(germanMortgage.measure);
    expect(euroQuotes.length).toBeGreaterThan(1);
    for (const quote of euroQuotes) {
      expect(germanyText).toContain(`${quote.base} → ${quote.quote}`);
      expect(germanyText).toContain(`Source: ${quote.source_name}`);
    }
    expect(germanyText).toContain('without ranking one above another');

    const missing = await app.inject({ url: '/country/Narnia' });
    expect(missing.statusCode).toBe(404);
    expect(missing.body).not.toContain('Copy these figures');
    expect(missing.body).not.toContain('id="country-figures-text"');
    await app.close();
  });

  it('lets people follow or unfollow a country from its country page, with favorites kept in this browser', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();

    const usPage = await app.inject({ url: '/country/US' });
    const usMortgage = storedMortgageQuotesForCountry(data.mortgages, 'US')[0]!;
    const usInflation = storedInflationQuotesForCountry(data.inflation, 'US')[0]!;
    const usCost = storedCostQuotesForCountry(data.costOfLiving, 'US')[0]!;
    expect(usPage.statusCode).toBe(200);
    expect(usPage.body).toContain('Follow this country');
    expect(usPage.body).toContain('href="#follow-country"');
    expect(usPage.body).toContain('Follow United States');
    expect(usPage.body).toContain('data-follow="country"');
    expect(usPage.body).toContain('data-code="US"');
    expect(usPage.body).toContain('data-followed-label="unfollow"');
    expect(usPage.body).toContain('You can unfollow it here without clearing the other countries and currencies you follow');
    expect(usPage.body).toContain('Favorites stay in this browser. No account is needed.');
    expect(usPage.body).toContain('id="follow-status"');
    expect(usPage.body).toContain('aria-live="polite"');
    expect(usPage.body).toContain('href="/#favorites"');
    expect(usPage.body).toContain(FAVORITES_STORAGE_KEY);
    expect(usPage.body).toContain(usMortgage.source_name);
    expect(usPage.body).toContain(usMortgage.measure);
    expect(usPage.body).toContain(new Date(usMortgage.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    expect(usPage.body).toContain('lender survey');
    expect(usPage.body).toContain('fixed');
    expect(usPage.body).toContain('not central-bank policy rates');
    expect(usPage.body).toContain(usInflation.measure);
    expect(usPage.body).toContain('year over year');
    expect(usPage.body).toContain(usInflation.source_name);
    expect(usPage.body).toContain(usCost.measure);
    expect(usPage.body).toContain(`year ${usCost.period}`);
    expect(usPage.body).toContain(usCost.source_name);
    expect(usPage.body).toContain('not a precise personal budget');
    expect(usPage.body).toContain('not personal financial advice');
    expect(usPage.body).not.toContain('Bloomberg');
    expect(usPage.body).not.toContain('create an account');

    const japanPage = await app.inject({ url: '/country/JP' });
    const japanInflation = storedInflationQuotesForCountry(data.inflation, 'JP')[0]!;
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    const japanFx = usdExchangeQuotesForCurrency(data.fx, 'JPY');
    expect(japanPage.statusCode).toBe(200);
    expect(japanPage.body).toContain('Follow Japan');
    expect(japanPage.body).toContain('data-code="JP"');
    expect(japanPage.body).toContain('data-followed-label="unfollow"');
    expect(japanPage.body).toContain('No stored official mortgage rate is available for Japan');
    expect(japanPage.body).toContain('PriceMCP does not invent a missing figure');
    expect(japanFx.length).toBeGreaterThan(0);
    expect(japanPage.body).toContain(japanFx[0]!.source_name);
    expect(japanPage.body).toContain(japanInflation.measure);
    expect(japanPage.body).toContain('year over year');
    expect(japanPage.body).toContain(japanInflation.source_name);
    expect(japanPage.body).toContain(new Date(japanInflation.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    expect(japanPage.body).not.toContain(missingStoredInflationFigureText('Japan'));
    expect(japanPage.body).toContain(japanCost.measure);
    expect(japanPage.body).toContain(`year ${japanCost.period}`);
    expect(japanPage.body).toContain(japanCost.source_name);
    expect(japanPage.body).toContain('not a precise personal budget');

    const germanyPage = await app.inject({ url: '/country/DE' });
    const germanMortgage = storedMortgageQuotesForCountry(data.mortgages, 'DE')[0]!;
    expect(germanyPage.statusCode).toBe(200);
    expect(germanyPage.body).toContain('Follow Germany');
    expect(germanyPage.body).toContain(germanMortgage.source_name);
    expect(germanyPage.body).toContain('national average');
    expect(germanyPage.body).toContain(germanMortgage.measure);

    const argentinaPage = await app.inject({ url: '/country/AR' });
    expect(argentinaPage.statusCode).toBe(200);
    expect(argentinaPage.body).toContain('Follow Argentina');
    expect(argentinaPage.body).toContain('No stored official exchange-rate quote against the US dollar is available for Argentina');
    expect(argentinaPage.body).toContain('does not invent a missing rate or a cross rate');

    expect(favoritesClientScript).toContain('localStorage');
    expect(favoritesClientScript).toContain("document.getElementById('follow-status')");
    expect(favoritesClientScript).toContain("button.dataset.followedLabel==='unfollow'");
    expect(favoritesClientScript).toContain("'Unfollow '");
    expect(favoritesClientScript).toContain('is now followed');
    expect(favoritesClientScript).toContain('is no longer followed');
    expect(favoritesClientScript).toContain('Favorites stay in this browser');
    expect(favoritesClientScript).toContain('No account is needed');
    expect(favoritesClientScript).toContain('Each figure on this page still shows its source, date, and what it measures');
    expect(favoritesClientScript).not.toContain('fetch(');

    const missing = await app.inject({ url: '/country/Narnia' });
    expect(missing.statusCode).toBe(404);
    expect(missing.body).not.toContain('id="follow-country"');
    expect(missing.body).not.toContain('id="follow-status"');
    expect(missing.body).not.toContain('data-followed-label="unfollow"');
    expect(missing.body).not.toContain('Follow Narnia');
    await app.close();
  });

  it('lets people open the currency converter with that country’s currency already selected', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    expect(countryConvertPath('jpy')).toBe('/convert?amount=100&from=USD&to=JPY');
    expect(countryConvertPath('eur')).toBe('/convert?amount=100&from=USD&to=EUR');
    expect(countryConvertPath('usd')).toBe('/convert?amount=100&from=USD&to=USD');
    expect(countryConvertPath('ars')).toBe('/convert?amount=100&from=USD&to=ARS');

    const japanPage = await app.inject({ url: '/country/JP' });
    const japanFx = usdExchangeQuotesForCurrency(data.fx, 'JPY');
    const japanPair = latestStoredQuotesForPair(data.fx, 'USD', 'JPY');
    const japanInflation = storedInflationQuotesForCountry(data.inflation, 'JP')[0]!;
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    expect(japanPage.statusCode).toBe(200);
    expect(japanPage.body).toContain('Convert money with the Japanese yen');
    expect(japanPage.body).toContain('already selected');
    expect(japanPage.body).toContain('href="#convert-start"');
    expect(japanPage.body).toContain('href="/convert?amount=100&amp;from=USD&amp;to=JPY"');
    expect(japanPage.body).toContain('<a href="/convert?amount=100&amp;from=USD&amp;to=JPY">Convert</a>');
    expect(japanPage.body).toContain('Convert US dollars to Japanese yen');
    expect(japanPage.body).toContain('stored official quote');
    expect(japanPage.body).toContain('source and date');
    expect(japanFx.length).toBeGreaterThan(0);
    expect(japanPair.length).toBeGreaterThan(0);
    expect(japanPage.body).toContain(japanFx[0]!.source_name);
    expect(japanPage.body).toContain('No stored official mortgage rate is available for Japan');
    expect(japanPage.body).toContain(japanInflation.measure);
    expect(japanPage.body).toContain('year over year');
    expect(japanPage.body).toContain(japanCost.measure);
    expect(japanPage.body).toContain(`year ${japanCost.period}`);
    expect(japanPage.body).toContain('not a precise personal budget');
    expect(japanPage.body).toContain('not personal financial advice');
    expect(japanPage.body).not.toContain('Bloomberg');

    const japanConvert = await app.inject({ url: countryConvertPath('JPY') });
    expect(japanConvert.statusCode).toBe(200);
    expect(japanConvert.body).toContain('value="USD" selected');
    expect(japanConvert.body).toContain('value="JPY" selected');
    expect(japanConvert.body).toContain('converted with the latest stored official rate for USD to JPY');
    expect(japanConvert.body).toContain('quoted conversion, not a bank’s customer price');
    for (const stored of japanPair) {
      const converted = stored.base === 'USD' ? 100 * stored.rate : 100 / stored.rate;
      expect(japanConvert.body).toContain(formatMoney(converted, 'JPY'));
      expect(japanConvert.body).toContain(stored.source_name);
      expect(japanConvert.body).toContain(new Date(stored.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    }
    expect(japanConvert.body).toContain('href="/country/JP"');

    const germanyPage = await app.inject({ url: '/country/DE' });
    const euroPair = latestStoredQuotesForPair(data.fx, 'USD', 'EUR');
    const germanMortgage = storedMortgageQuotesForCountry(data.mortgages, 'DE')[0]!;
    expect(germanyPage.statusCode).toBe(200);
    expect(germanyPage.body).toContain('Convert money with the euro');
    expect(germanyPage.body).toContain('href="/convert?amount=100&amp;from=USD&amp;to=EUR"');
    expect(germanyPage.body).toContain('without ranking one above another');
    expect(euroPair.length).toBeGreaterThan(1);
    expect(germanyPage.body).toContain(germanMortgage.source_name);
    expect(germanyPage.body).toContain('national average');
    expect(germanyPage.body).toContain('not central-bank policy rates');

    const germanyConvert = await app.inject({ url: countryConvertPath('EUR') });
    expect(germanyConvert.body).toContain('value="EUR" selected');
    expect(germanyConvert.body).toContain('Sources are listed without ranking one above another');
    for (const stored of euroPair) {
      const converted = stored.base === 'USD' ? 100 * stored.rate : 100 / stored.rate;
      expect(germanyConvert.body).toContain(formatMoney(converted, 'EUR'));
      expect(germanyConvert.body).toContain(stored.source_name);
      expect(germanyConvert.body).toContain(new Date(stored.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    }

    const usPage = await app.inject({ url: '/country/US' });
    const usMortgage = storedMortgageQuotesForCountry(data.mortgages, 'US')[0]!;
    const usInflation = storedInflationQuotesForCountry(data.inflation, 'US')[0]!;
    const usCost = storedCostQuotesForCountry(data.costOfLiving, 'US')[0]!;
    expect(usPage.statusCode).toBe(200);
    expect(usPage.body).toContain('Convert money with the US dollar');
    expect(usPage.body).toContain('href="/convert?amount=100&amp;from=USD&amp;to=USD"');
    expect(usPage.body).toContain('No exchange rate is needed when both sides use the same currency');
    expect(usPage.body).toContain('PriceMCP does not invent a USD to USD rate');
    expect(usPage.body).toContain(usMortgage.source_name);
    expect(usPage.body).toContain('lender survey');
    expect(usPage.body).toContain(usInflation.measure);
    expect(usPage.body).toContain('year over year');
    expect(usPage.body).toContain(usCost.measure);
    expect(usPage.body).toContain(`year ${usCost.period}`);

    const usConvert = await app.inject({ url: countryConvertPath('USD') });
    expect(usConvert.body).toContain('value="USD" selected');
    expect(usConvert.body).toContain('No exchange rate is needed');
    expect(usConvert.body).toContain(formatMoney(100, 'USD'));
    expect(usConvert.body).not.toContain('Latest stored rate from this source');

    const argentinaPage = await app.inject({ url: '/country/AR' });
    expect(usdExchangeQuotesForCurrency(data.fx, 'ARS')).toEqual([]);
    expect(latestStoredQuotesForPair(data.fx, 'USD', 'ARS')).toEqual([]);
    expect(argentinaPage.statusCode).toBe(200);
    expect(argentinaPage.body).toContain('Convert money with the Argentine peso');
    expect(argentinaPage.body).toContain('href="/convert?amount=100&amp;from=USD&amp;to=ARS"');
    expect(argentinaPage.body).toContain('No stored official exchange-rate quote covers US dollars and the Argentine peso');
    expect(argentinaPage.body).toContain('PriceMCP says so instead of inventing a rate');
    expect(argentinaPage.body).toContain('No stored official mortgage rate is available for Argentina');

    const argentinaConvert = await app.inject({ url: countryConvertPath('ARS') });
    expect(argentinaConvert.statusCode).toBe(200);
    expect(argentinaConvert.body).toContain('value="ARS" selected');
    expect(argentinaConvert.body).toContain('No stored official exchange rate covers USD to ARS');
    expect(argentinaConvert.body).toContain('PriceMCP does not invent a cross rate or a missing quote');
    expect(argentinaConvert.body).not.toContain('Latest stored rate from this source');
    expect(argentinaConvert.body).not.toContain('data-reverse-conversion');

    const defaults = await app.inject({ url: '/convert' });
    expect(defaults.body).toContain('value="USD" selected');
    expect(defaults.body).toContain('value="EUR" selected');

    const missing = await app.inject({ url: '/country/Narnia' });
    expect(missing.statusCode).toBe(404);
    expect(missing.body).not.toContain('id="convert-start"');
    expect(missing.body).not.toContain('Convert US dollars to');
    await app.close();
  });

  it('says plainly when a country has no stored inflation figure, and keeps measure, source, and date when a figure is shown', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    expect(storedInflationQuotesForCountry(data.inflation, 'NP')).toEqual([]);
    expect(storedInflationQuotesForCountry(data.inflation, 'ZW')).toEqual([]);
    expect(storedInflationQuotesForCountry(data.inflation, 'US').length).toBeGreaterThan(0);
    expect(storedInflationQuotesForCountry(data.inflation, 'JP').length).toBeGreaterThan(0);
    expect(resolveCountry(data, 'NP')?.name).toBe('Nepal');
    expect(resolveCountry(data, 'ZW')?.name).toBe('Zimbabwe');

    const inflationSection = (html: string) => {
      const match = html.match(/<section class="rates-section" id="inflation"[\s\S]*?<\/section>/);
      return match ? match[0] : '';
    };
    const unescape = (value: string) => value
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    const copiedText = (html: string) => {
      const match = html.match(/<textarea[^>]*id="country-figures-text"[^>]*>([\s\S]*?)<\/textarea>/);
      return match ? unescape(match[1]!) : '';
    };

    const nepalPage = await app.inject({ url: '/country/NP' });
    const nepalCost = storedCostQuotesForCountry(data.costOfLiving, 'NP')[0]!;
    expect(nepalPage.statusCode).toBe(200);
    expect(nepalPage.body).toContain('Nepal');
    expect(nepalPage.body).toContain(missingStoredInflationFigureText('Nepal'));
    expect(nepalPage.body).toContain('No stored inflation figure is available for Nepal');
    expect(nepalPage.body).toContain('PriceMCP does not invent one');
    expect(nepalPage.body).toContain('If no stored inflation figure is available, PriceMCP says so instead of inventing one');
    expect(inflationSection(nepalPage.body)).toContain(missingStoredInflationFigureText('Nepal'));
    expect(inflationSection(nepalPage.body)).not.toMatch(/\d+\.\d+%/);
    expect(inflationSection(nepalPage.body)).not.toContain('What this measures');
    expect(inflationSection(nepalPage.body)).not.toContain('year over year');
    expect(copiedText(nepalPage.body)).toContain(missingStoredInflationFigureText('Nepal'));
    expect(countryFiguresPlainText(data, 'NP')).toContain(missingStoredInflationFigureText('Nepal'));
    expect(nepalPage.body).toContain(nepalCost.measure);
    expect(nepalPage.body).toContain(`year ${nepalCost.period}`);
    expect(nepalPage.body).toContain(nepalCost.source_name);
    expect(nepalPage.body).toContain('not a precise personal budget');
    expect(nepalPage.body).toContain('not personal financial advice');
    expect(nepalPage.body).not.toContain('Bloomberg');

    const zimbabwePage = await app.inject({ url: '/country/ZW' });
    expect(zimbabwePage.statusCode).toBe(200);
    expect(zimbabwePage.body).toContain('Zimbabwe');
    expect(zimbabwePage.body).toContain(missingStoredInflationFigureText('Zimbabwe'));
    expect(inflationSection(zimbabwePage.body)).not.toMatch(/\d+\.\d+%/);
    expect(copiedText(zimbabwePage.body)).toContain(missingStoredInflationFigureText('Zimbabwe'));

    const usPage = await app.inject({ url: '/country/US' });
    const usInflation = storedInflationQuotesForCountry(data.inflation, 'US')[0]!;
    expect(usPage.statusCode).toBe(200);
    expect(usPage.body).not.toContain(missingStoredInflationFigureText('United States'));
    expect(inflationSection(usPage.body)).toContain('What this measures');
    expect(inflationSection(usPage.body)).toContain(usInflation.measure);
    expect(inflationSection(usPage.body)).toContain('year over year');
    expect(inflationSection(usPage.body)).toContain(usInflation.source_name);
    expect(inflationSection(usPage.body)).toContain(new Date(usInflation.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    expect(copiedText(usPage.body)).toContain(`What this measures: ${usInflation.measure}`);
    expect(copiedText(usPage.body)).toContain(`Source: ${usInflation.source_name}`);
    expect(copiedText(usPage.body)).toContain(`Date: ${new Date(usInflation.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`);
    expect(copiedText(usPage.body)).not.toContain(missingStoredInflationFigureText('United States'));

    const japanPage = await app.inject({ url: '/country/JP' });
    const japanInflation = storedInflationQuotesForCountry(data.inflation, 'JP')[0]!;
    expect(japanPage.statusCode).toBe(200);
    expect(japanPage.body).not.toContain(missingStoredInflationFigureText('Japan'));
    expect(inflationSection(japanPage.body)).toContain(japanInflation.measure);
    expect(inflationSection(japanPage.body)).toContain(japanInflation.source_name);
    expect(inflationSection(japanPage.body)).toContain(new Date(japanInflation.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    expect(japanPage.body).toContain('Each stored figure keeps its source and date');

    const withoutInflation = {
      ...data,
      inflation: { generated_at: data.inflation.generated_at, quotes: data.inflation.quotes.filter((quote) => !('country' in quote) || quote.country !== 'US') }
    };
    const stripped = countryPage(withoutInflation, 'US');
    expect(stripped).toBeTruthy();
    expect(stripped).toContain(missingStoredInflationFigureText('United States'));
    expect(stripped).toContain('No stored inflation figure is available for United States');
    expect(inflationSection(stripped!)).not.toContain(usInflation.source_name);
    expect(inflationSection(stripped!)).not.toMatch(/\d+\.\d+%/);
    const strippedText = countryFiguresPlainText(withoutInflation, 'US') || '';
    const inflationPlain = strippedText.split('\nInflation\n')[1]?.split('\nCost of living\n')[0] || '';
    expect(strippedText).toContain(missingStoredInflationFigureText('United States'));
    expect(inflationPlain).toContain(missingStoredInflationFigureText('United States'));
    expect(inflationPlain).not.toContain(usInflation.measure);
    expect(inflationPlain).not.toContain(`Source: ${usInflation.source_name}`);
    expect(inflationPlain).not.toMatch(/\d+\.\d+%/);

    const missing = await app.inject({ url: '/country/Narnia' });
    expect(missing.statusCode).toBe(404);
    expect(missing.body).not.toContain(missingStoredInflationFigureText('Narnia'));
    await app.close();
  });

  it('says plainly when a country has no stored cost-of-living figure, and keeps measure, year, and source when a figure is shown', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    expect(storedCostQuotesForCountry(data.costOfLiving, 'SS')).toEqual([]);
    expect(storedCostQuotesForCountry(data.costOfLiving, 'VE')).toEqual([]);
    expect(storedCostQuotesForCountry(data.costOfLiving, 'US').length).toBeGreaterThan(0);
    expect(storedCostQuotesForCountry(data.costOfLiving, 'JP').length).toBeGreaterThan(0);
    expect(resolveCountry(data, 'SS')?.name).toBe('South Sudan');
    expect(resolveCountry(data, 'VE')?.name).toBe('Venezuela, RB');

    const costSection = (html: string) => {
      const match = html.match(/<section class="rates-section" id="cost-of-living"[\s\S]*?<\/section>/);
      return match ? match[0] : '';
    };
    const unescape = (value: string) => value
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    const copiedText = (html: string) => {
      const match = html.match(/<textarea[^>]*id="country-figures-text"[^>]*>([\s\S]*?)<\/textarea>/);
      return match ? unescape(match[1]!) : '';
    };

    const southSudanPage = await app.inject({ url: '/country/SS' });
    expect(southSudanPage.statusCode).toBe(200);
    expect(southSudanPage.body).toContain('South Sudan');
    expect(southSudanPage.body).toContain(missingStoredCostOfLivingFigureText('South Sudan'));
    expect(southSudanPage.body).toContain('No stored cost-of-living figure is available for South Sudan');
    expect(southSudanPage.body).toContain('PriceMCP does not invent one');
    expect(southSudanPage.body).toContain('If no stored cost-of-living figure is available, PriceMCP says so instead of inventing one');
    expect(costSection(southSudanPage.body)).toContain(missingStoredCostOfLivingFigureText('South Sudan'));
    expect(costSection(southSudanPage.body)).not.toContain('Purchasing-power price level');
    expect(costSection(southSudanPage.body)).not.toContain('Cost of living · year');
    expect(copiedText(southSudanPage.body)).toContain(missingStoredCostOfLivingFigureText('South Sudan'));
    expect(countryFiguresPlainText(data, 'SS')).toContain(missingStoredCostOfLivingFigureText('South Sudan'));
    expect(southSudanPage.body).toContain('not personal financial advice');
    expect(southSudanPage.body).not.toContain('Bloomberg');

    const venezuelaPage = await app.inject({ url: '/country/VE' });
    expect(venezuelaPage.statusCode).toBe(200);
    expect(venezuelaPage.body).toContain('Venezuela, RB');
    expect(venezuelaPage.body).toContain(missingStoredCostOfLivingFigureText('Venezuela, RB'));
    expect(costSection(venezuelaPage.body)).not.toContain('Purchasing-power price level');
    expect(copiedText(venezuelaPage.body)).toContain(missingStoredCostOfLivingFigureText('Venezuela, RB'));

    const usPage = await app.inject({ url: '/country/US' });
    const usCost = storedCostQuotesForCountry(data.costOfLiving, 'US')[0]!;
    expect(usPage.statusCode).toBe(200);
    expect(usPage.body).not.toContain(missingStoredCostOfLivingFigureText('United States'));
    expect(costSection(usPage.body)).toContain(usCost.measure);
    expect(costSection(usPage.body)).toContain(`year ${usCost.period}`);
    expect(costSection(usPage.body)).toContain(usCost.source_name);
    expect(costSection(usPage.body)).toContain('not a precise personal budget');
    expect(copiedText(usPage.body)).toContain(`What this measures: ${usCost.measure}`);
    expect(copiedText(usPage.body)).toContain(`Year: ${usCost.period}`);
    expect(copiedText(usPage.body)).toContain(`Source: ${usCost.source_name}`);
    expect(copiedText(usPage.body)).toContain('not a precise personal budget');
    expect(copiedText(usPage.body)).not.toContain(missingStoredCostOfLivingFigureText('United States'));

    const japanPage = await app.inject({ url: '/country/JP' });
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    expect(japanPage.statusCode).toBe(200);
    expect(japanPage.body).not.toContain(missingStoredCostOfLivingFigureText('Japan'));
    expect(costSection(japanPage.body)).toContain(japanCost.measure);
    expect(costSection(japanPage.body)).toContain(`year ${japanCost.period}`);
    expect(costSection(japanPage.body)).toContain(japanCost.source_name);
    expect(costSection(japanPage.body)).toContain('not a precise personal budget');
    expect(japanPage.body).toContain('Each stored figure keeps its source');

    const withoutCost = {
      ...data,
      costOfLiving: { generated_at: data.costOfLiving.generated_at, quotes: data.costOfLiving.quotes.filter((quote) => !('country' in quote) || quote.country !== 'US') }
    };
    const stripped = countryPage(withoutCost, 'US');
    expect(stripped).toBeTruthy();
    expect(stripped).toContain(missingStoredCostOfLivingFigureText('United States'));
    expect(stripped).toContain('No stored cost-of-living figure is available for United States');
    expect(costSection(stripped!)).not.toContain(usCost.source_name);
    expect(costSection(stripped!)).not.toContain('Purchasing-power price level');
    const strippedText = countryFiguresPlainText(withoutCost, 'US') || '';
    const costPlain = strippedText.split('\nCost of living\n')[1]?.split('\nWhat one US dollar is worth here\n')[0] || '';
    expect(strippedText).toContain(missingStoredCostOfLivingFigureText('United States'));
    expect(costPlain).toContain(missingStoredCostOfLivingFigureText('United States'));
    expect(costPlain).not.toContain(usCost.measure);
    expect(costPlain).not.toContain(`Source: ${usCost.source_name}`);
    expect(costPlain).not.toContain(`Year: ${usCost.period}`);

    const missing = await app.inject({ url: '/country/Narnia' });
    expect(missing.statusCode).toBe(404);
    expect(missing.body).not.toContain(missingStoredCostOfLivingFigureText('Narnia'));
    await app.close();
  });

  it('says plainly when a country has no stored purchasing-power figure, and keeps measure, year, and source when a figure is shown', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    expect(storedCostQuotesForCountry(data.costOfLiving, 'SS')).toEqual([]);
    expect(storedCostQuotesForCountry(data.costOfLiving, 'VE')).toEqual([]);
    expect(storedCostQuotesForCountry(data.costOfLiving, 'US').length).toBeGreaterThan(0);
    expect(storedCostQuotesForCountry(data.costOfLiving, 'JP').length).toBeGreaterThan(0);
    expect(resolveCountry(data, 'SS')?.name).toBe('South Sudan');
    expect(resolveCountry(data, 'VE')?.name).toBe('Venezuela, RB');

    const dollarSection = (html: string) => {
      const match = html.match(/<section class="rates-section" id="dollar-worth"[\s\S]*?<\/section>/);
      return match ? match[0] : '';
    };
    const unescape = (value: string) => value
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    const copiedText = (html: string) => {
      const match = html.match(/<textarea[^>]*id="country-figures-text"[^>]*>([\s\S]*?)<\/textarea>/);
      return match ? unescape(match[1]!) : '';
    };
    const formatWorth = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value);

    const southSudanPage = await app.inject({ url: '/country/SS' });
    expect(southSudanPage.statusCode).toBe(200);
    expect(southSudanPage.body).toContain('South Sudan');
    expect(southSudanPage.body).toContain(missingStoredPurchasingPowerFigureText('South Sudan'));
    expect(southSudanPage.body).toContain('No stored purchasing-power figure is available for South Sudan');
    expect(southSudanPage.body).toContain('PriceMCP does not invent one');
    expect(southSudanPage.body).toContain('If no stored purchasing-power figure is available, PriceMCP says so instead of inventing one');
    expect(dollarSection(southSudanPage.body)).toContain(missingStoredPurchasingPowerFigureText('South Sudan'));
    expect(dollarSection(southSudanPage.body)).not.toContain('What 1 US dollar is worth here');
    expect(dollarSection(southSudanPage.body)).not.toContain('Purchasing power compared with the United States');
    expect(dollarSection(southSudanPage.body)).not.toMatch(/\$\d/);
    expect(copiedText(southSudanPage.body)).toContain(missingStoredPurchasingPowerFigureText('South Sudan'));
    expect(countryFiguresPlainText(data, 'SS')).toContain(missingStoredPurchasingPowerFigureText('South Sudan'));
    expect(southSudanPage.body).toContain('not personal financial advice');
    expect(southSudanPage.body).not.toContain('Bloomberg');

    const venezuelaPage = await app.inject({ url: '/country/VE' });
    expect(venezuelaPage.statusCode).toBe(200);
    expect(venezuelaPage.body).toContain('Venezuela, RB');
    expect(venezuelaPage.body).toContain(missingStoredPurchasingPowerFigureText('Venezuela, RB'));
    expect(dollarSection(venezuelaPage.body)).not.toContain('What 1 US dollar is worth here');
    expect(dollarSection(venezuelaPage.body)).not.toMatch(/\$\d/);
    expect(copiedText(venezuelaPage.body)).toContain(missingStoredPurchasingPowerFigureText('Venezuela, RB'));

    const usPage = await app.inject({ url: '/country/US' });
    const usCost = storedCostQuotesForCountry(data.costOfLiving, 'US')[0]!;
    expect(usPage.statusCode).toBe(200);
    expect(usPage.body).not.toContain(missingStoredPurchasingPowerFigureText('United States'));
    expect(dollarSection(usPage.body)).toContain(usCost.measure);
    expect(dollarSection(usPage.body)).toContain(`year ${usCost.period}`);
    expect(dollarSection(usPage.body)).toContain(usCost.source_name);
    expect(dollarSection(usPage.body)).toContain(formatWorth(usCost.usd_purchasing_power));
    expect(dollarSection(usPage.body)).toContain('not a precise personal budget');
    expect(copiedText(usPage.body)).toContain(`What this measures: ${usCost.measure}`);
    expect(copiedText(usPage.body)).toContain(`Year: ${usCost.period}`);
    expect(copiedText(usPage.body)).toContain(`Source: ${usCost.source_name}`);
    expect(copiedText(usPage.body)).toContain('not a precise personal budget');
    expect(copiedText(usPage.body)).not.toContain(missingStoredPurchasingPowerFigureText('United States'));

    const japanPage = await app.inject({ url: '/country/JP' });
    const japanCost = storedCostQuotesForCountry(data.costOfLiving, 'JP')[0]!;
    expect(japanPage.statusCode).toBe(200);
    expect(japanPage.body).not.toContain(missingStoredPurchasingPowerFigureText('Japan'));
    expect(dollarSection(japanPage.body)).toContain(japanCost.measure);
    expect(dollarSection(japanPage.body)).toContain(`year ${japanCost.period}`);
    expect(dollarSection(japanPage.body)).toContain(japanCost.source_name);
    expect(dollarSection(japanPage.body)).toContain(formatWorth(japanCost.usd_purchasing_power));
    expect(dollarSection(japanPage.body)).toContain('not a precise personal budget');
    expect(japanPage.body).toContain('Each figure states the measure and year, keeps its source, and is not a precise personal budget');

    const withoutCost = {
      ...data,
      costOfLiving: { generated_at: data.costOfLiving.generated_at, quotes: data.costOfLiving.quotes.filter((quote) => !('country' in quote) || quote.country !== 'US') }
    };
    const stripped = countryPage(withoutCost, 'US');
    expect(stripped).toBeTruthy();
    expect(stripped).toContain(missingStoredPurchasingPowerFigureText('United States'));
    expect(stripped).toContain('No stored purchasing-power figure is available for United States');
    expect(dollarSection(stripped!)).not.toContain(usCost.source_name);
    expect(dollarSection(stripped!)).not.toContain('What 1 US dollar is worth here');
    expect(dollarSection(stripped!)).not.toMatch(/\$\d/);
    const strippedText = countryFiguresPlainText(withoutCost, 'US') || '';
    const dollarPlain = strippedText.split('\nWhat one US dollar is worth here\n')[1] || '';
    expect(strippedText).toContain(missingStoredPurchasingPowerFigureText('United States'));
    expect(dollarPlain).toContain(missingStoredPurchasingPowerFigureText('United States'));
    expect(dollarPlain).not.toContain(usCost.measure);
    expect(dollarPlain).not.toContain(`Source: ${usCost.source_name}`);
    expect(dollarPlain).not.toContain(`Year: ${usCost.period}`);
    expect(dollarPlain).not.toMatch(/\$\d/);

    const withoutPurchasingPower = {
      ...data,
      costOfLiving: {
        generated_at: data.costOfLiving.generated_at,
        quotes: data.costOfLiving.quotes.map((quote) => (
          'country' in quote && quote.country === 'US' && quote.kind === 'cost_of_living'
            ? { ...quote, usd_purchasing_power: Number.NaN }
            : quote
        ))
      }
    };
    const missingPower = countryPage(withoutPurchasingPower, 'US');
    expect(missingPower).toBeTruthy();
    expect(dollarSection(missingPower!)).toContain(missingStoredPurchasingPowerFigureText('United States'));
    expect(dollarSection(missingPower!)).not.toContain('What 1 US dollar is worth here');
    expect(dollarSection(missingPower!)).not.toMatch(/\$\d/);
    expect(dollarSection(missingPower!)).not.toContain('$NaN');
    const missingPowerText = countryFiguresPlainText(withoutPurchasingPower, 'US') || '';
    const missingPowerPlain = missingPowerText.split('\nWhat one US dollar is worth here\n')[1] || '';
    expect(missingPowerPlain).toContain(missingStoredPurchasingPowerFigureText('United States'));
    expect(missingPowerPlain).not.toContain('Purchasing power:');
    expect(missingPowerPlain).not.toMatch(/\$\d/);

    const missing = await app.inject({ url: '/country/Narnia' });
    expect(missing.statusCode).toBe(404);
    expect(missing.body).not.toContain(missingStoredPurchasingPowerFigureText('Narnia'));
    await app.close();
  });
});
