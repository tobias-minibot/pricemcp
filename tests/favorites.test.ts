import { describe, expect, it } from 'vitest';
import {
  FAVORITES_STORAGE_KEY,
  emptyFavorites,
  favoritesClientScript,
  favoritesFiguresPlainText,
  orderByFavorites,
  parseFavorites,
  serializeFavorites,
  toggleFavorite,
  unfollowFavorite
} from '../src/favorites.js';
import { favoriteFigureChange, favoritesCatalog, NO_EARLIER_OBSERVATION_CHANGE } from '../src/consumer-home.js';
import { loadCostOfLivingSnapshot } from '../src/cost-of-living-snapshot.js';
import { loadFxSnapshot } from '../src/fx-snapshot.js';
import { loadInflationSnapshot } from '../src/inflation-snapshot.js';
import { loadMortgageSnapshot } from '../src/mortgage-snapshot.js';
import { loadRateHistorySnapshot } from '../src/rate-history-snapshot.js';
import { changeVersusPreviousObservation, findHistorySeries } from '../src/rate-history.js';
import { costOfLivingQuotes, exchangeQuotes, inflationQuotes, mortgageQuotes } from '../src/rates.js';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';

const setup = () => {
  const db = openDatabase(':memory:');
  seed(db);
  return db;
};

const snapshots = () => ({
  fx: loadFxSnapshot(),
  mortgages: loadMortgageSnapshot(),
  inflation: loadInflationSnapshot(),
  costOfLiving: loadCostOfLivingSnapshot(),
  history: loadRateHistorySnapshot()
});

describe('favorite countries and currencies', () => {
  it('keeps only valid saved codes and ignores invented or broken storage', () => {
    expect(parseFavorites('')).toEqual(emptyFavorites());
    expect(parseFavorites('{')).toEqual(emptyFavorites());
    expect(parseFavorites({ countries: ['jp', 'JP', 'Narnia', 'US'], currencies: ['jpy', 'EURO', 'USD'] })).toEqual({
      countries: ['JP', 'US'],
      currencies: ['JPY', 'USD']
    });
    expect(serializeFavorites({ countries: ['ca'], currencies: ['cad'] })).toBe('{"countries":["CA"],"currencies":["CAD"]}');
    expect(FAVORITES_STORAGE_KEY).toBe('pricemcp-favorites-v1');
  });

  it('lets a visitor follow and unfollow without ranking the remaining list', () => {
    const followed = toggleFavorite(emptyFavorites(), 'country', 'JP');
    expect(followed.countries).toEqual(['JP']);
    expect(toggleFavorite(followed, 'country', 'JP').countries).toEqual([]);
    expect(toggleFavorite(followed, 'currency', 'EUR').currencies).toEqual(['EUR']);
    expect(toggleFavorite(followed, 'country', 'Narnia')).toEqual(followed);

    const countries = [
      { code: 'CA', name: 'Canada' },
      { code: 'JP', name: 'Japan' },
      { code: 'US', name: 'United States' }
    ];
    expect(orderByFavorites(countries, ['US', 'JP'], (item) => [item.code]).map((item) => item.code)).toEqual(['US', 'JP', 'CA']);
    expect(orderByFavorites(countries, [], (item) => [item.code]).map((item) => item.code)).toEqual(['CA', 'JP', 'US']);
  });

  it('lets a visitor unfollow one country or currency without clearing the rest', () => {
    const followed = {
      countries: ['JP', 'US', 'CA'],
      currencies: ['JPY', 'EUR', 'CAD']
    };
    expect(unfollowFavorite(followed, 'country', 'US')).toEqual({
      countries: ['JP', 'CA'],
      currencies: ['JPY', 'EUR', 'CAD']
    });
    expect(unfollowFavorite(followed, 'currency', 'EUR')).toEqual({
      countries: ['JP', 'US', 'CA'],
      currencies: ['JPY', 'CAD']
    });
    expect(unfollowFavorite(followed, 'country', 'Narnia')).toEqual(parseFavorites(followed));
    expect(unfollowFavorite(followed, 'currency', 'EURO')).toEqual(parseFavorites(followed));
    expect(unfollowFavorite(emptyFavorites(), 'country', 'JP')).toEqual(emptyFavorites());

    const catalog = favoritesCatalog(snapshots());
    const remaining = unfollowFavorite(followed, 'country', 'US');
    const japan = catalog.countries.find((entry) => entry.code === 'JP');
    const canada = catalog.countries.find((entry) => entry.code === 'CA');
    const yen = catalog.currencies.find((entry) => entry.code === 'JPY');
    expect(remaining.countries).toEqual(['JP', 'CA']);
    expect(japan?.mortgage?.source || japan?.inflation?.source || japan?.cost?.source).toBeTruthy();
    expect(japan?.inflation?.date || japan?.cost?.date).toBeTruthy();
    expect(japan?.inflation?.change || japan?.cost?.change).toBeTruthy();
    expect(canada?.inflation?.source || canada?.cost?.source || canada?.mortgage?.source).toBeTruthy();
    expect(yen?.usd?.source).toBeTruthy();
    expect(yen?.usd?.date).toBeTruthy();
    expect(yen?.usd?.change).toBeTruthy();
  });

  it('builds a favorites catalog from stored official figures and never invents a missing rate', () => {
    const catalog = favoritesCatalog(snapshots());
    const japan = catalog.countries.find((entry) => entry.code === 'JP');
    const unitedStates = catalog.countries.find((entry) => entry.code === 'US');
    const yen = catalog.currencies.find((entry) => entry.code === 'JPY');
    expect(japan?.name).toBe('Japan');
    expect(unitedStates?.mortgage?.label).toMatch(/fixed|variable|mixed/i);
    expect(unitedStates?.mortgage?.label).toMatch(/lender survey|national average|posted rate|quoted average|effective average/);
    expect(unitedStates?.inflation?.label.toLowerCase()).toContain('year over year');
    expect(japan?.cost?.label).toContain('not a precise personal budget');
    expect(japan?.cost?.label.match(/not a precise personal budget/g)?.length).toBe(1);
    expect(japan?.cost?.value).toMatch(/^\$/);
    expect(yen?.usd?.label).toContain('Official published exchange rate');
    expect(yen?.usd?.source).toBeTruthy();
    expect(yen?.usd?.date).toBeTruthy();

    const mortgage = mortgageQuotes(loadMortgageSnapshot())
      .filter((quote) => quote.country === 'US')
      .sort((a, b) => a.source.localeCompare(b.source) || a.product.localeCompare(b.product))[0]!;
    expect(unitedStates?.mortgage?.source).toBe(mortgage.source_name);
    expect(unitedStates?.mortgage?.label).toContain(mortgage.product);
    const inflation = inflationQuotes(loadInflationSnapshot())
      .filter((quote) => quote.country === 'US')
      .sort((a, b) => a.source.localeCompare(b.source) || a.period.localeCompare(b.period))[0]!;
    expect(unitedStates?.inflation?.label).toContain(inflation.measure);
    const cost = costOfLivingQuotes(loadCostOfLivingSnapshot()).find((quote) => quote.country === 'JP')!;
    expect(japan?.cost?.label).toContain(cost.measure);
    expect(japan?.cost?.label).toContain(`year ${cost.period}`);
    expect(japan?.cost?.source).toBe(cost.source_name);
    const fx = exchangeQuotes(loadFxSnapshot()).find((quote) => (quote.base === 'USD' && quote.quote === 'JPY') || (quote.base === 'JPY' && quote.quote === 'USD'))!;
    expect(yen?.usd?.source).toBe(fx.source_name);

    const empty = favoritesCatalog({
      fx: { generated_at: '', quotes: [] },
      mortgages: { generated_at: '', quotes: [] },
      inflation: { generated_at: '', quotes: [] },
      costOfLiving: { generated_at: '', quotes: [] }
    });
    expect(empty.countries).toEqual([]);
    expect(empty.currencies).toEqual([]);
  });

  it('shows how each stored favorite figure changed versus the previous published observation', () => {
    const history = loadRateHistorySnapshot();
    const catalog = favoritesCatalog(snapshots(), history);
    const unitedStates = catalog.countries.find((entry) => entry.code === 'US');
    const japan = catalog.countries.find((entry) => entry.code === 'JP');
    const yen = catalog.currencies.find((entry) => entry.code === 'JPY');

    const mortgage = mortgageQuotes(loadMortgageSnapshot())
      .filter((quote) => quote.country === 'US')
      .sort((a, b) => a.source.localeCompare(b.source) || a.product.localeCompare(b.product))[0]!;
    const mortgageSeries = findHistorySeries(history, mortgage)!;
    const mortgageChange = changeVersusPreviousObservation(mortgageSeries.points, { observed_at: mortgage.observed_at, value: mortgage.rate });
    expect(mortgageChange).toBeTruthy();
    expect(unitedStates?.mortgage?.change).toBe(favoriteFigureChange(mortgage, history));
    expect(unitedStates?.mortgage?.change).toMatch(/^(Up|Down|Unchanged)/);
    expect(unitedStates?.mortgage?.change).toContain('previous published observation');
    expect(unitedStates?.mortgage?.change).not.toContain(NO_EARLIER_OBSERVATION_CHANGE);

    const inflation = inflationQuotes(loadInflationSnapshot())
      .filter((quote) => quote.country === 'US')
      .sort((a, b) => a.source.localeCompare(b.source) || a.period.localeCompare(b.period))[0]!;
    expect(unitedStates?.inflation?.change).toBe(favoriteFigureChange(inflation, history));
    expect(unitedStates?.inflation?.label.toLowerCase()).toContain('year over year');

    const cost = costOfLivingQuotes(loadCostOfLivingSnapshot()).find((quote) => quote.country === 'JP')!;
    expect(japan?.cost?.change).toBe(favoriteFigureChange(cost, history));
    expect(japan?.cost?.change).toContain('previous published observation');
    expect(japan?.cost?.label).toContain('not a precise personal budget');

    const fx = exchangeQuotes(loadFxSnapshot()).find((quote) => (quote.base === 'USD' && quote.quote === 'JPY') || (quote.base === 'JPY' && quote.quote === 'USD'))!;
    expect(yen?.usd?.change).toBe(favoriteFigureChange(fx, history));
    expect(yen?.usd?.change).toMatch(/previous published observation|does not invent a change/);
  });

  it('says when no earlier observation is stored instead of inventing a change', () => {
    const history = loadRateHistorySnapshot();
    const inflation = inflationQuotes(loadInflationSnapshot()).find((quote) => quote.source === 'oecd' && quote.country === 'US')!;
    const series = findHistorySeries(history, inflation)!;
    expect(series.points.length).toBe(1);
    expect(favoriteFigureChange(inflation, history)).toBe(NO_EARLIER_OBSERVATION_CHANGE);

    const catalog = favoritesCatalog(snapshots(), { generated_at: '', series: [] });
    const unitedStates = catalog.countries.find((entry) => entry.code === 'US');
    const yen = catalog.currencies.find((entry) => entry.code === 'JPY');
    expect(unitedStates?.mortgage?.change).toBe(NO_EARLIER_OBSERVATION_CHANGE);
    expect(unitedStates?.inflation?.change).toBe(NO_EARLIER_OBSERVATION_CHANGE);
    expect(unitedStates?.cost?.change).toBe(NO_EARLIER_OBSERVATION_CHANGE);
    expect(yen?.usd?.change).toBe(NO_EARLIER_OBSERVATION_CHANGE);
    expect(unitedStates?.mortgage?.value).toBeTruthy();
  });

  it('compares the stored figure with the previous observation and ignores later stored history', () => {
    const history = loadRateHistorySnapshot();
    const later = exchangeQuotes(loadFxSnapshot()).find((quote) => {
      const series = findHistorySeries(history, quote);
      return Boolean(series && series.points.at(-1)!.observed_at.slice(0, 10) > quote.observed_at.slice(0, 10));
    })!;
    const series = findHistorySeries(history, later)!;
    const previous = changeVersusPreviousObservation(series.points, { observed_at: later.observed_at, value: later.rate })!;
    expect(previous.previous.observed_at.slice(0, 10) < later.observed_at.slice(0, 10)).toBe(true);
    expect(series.points.at(-1)!.observed_at.slice(0, 10) > later.observed_at.slice(0, 10)).toBe(true);
    const text = favoriteFigureChange(later, history);
    expect(text).toContain('previous published observation');
    expect(text).not.toContain(series.points.at(-1)!.observed_at.slice(0, 10));
    expect(changeVersusPreviousObservation([{ observed_at: later.observed_at, value: later.rate }], { observed_at: later.observed_at, value: later.rate })).toBeNull();
  });

  it('lets visitors save favorites in the browser and see them first, with no account', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const home = await app.inject({ url: '/' });
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain('Your favorites');
    expect(home.body).toContain('Favorites stay in this browser. No account is needed.');
    expect(home.body).toContain('unfollow one country or currency without clearing the rest');
    expect(home.body).toContain('Open a followed country to see its mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power together');
    expect(home.body).toContain('previous published observation');
    expect(home.body).toContain('id="favorites-catalog"');
    expect(home.body).toContain('"change":');
    expect(home.body).toContain(FAVORITES_STORAGE_KEY);
    expect(favoritesClientScript).toContain('figure.change');
    expect(home.body).toContain('Follow United States');
    expect(home.body).toContain('Follow Japan');
    expect(home.body).toContain('Follow JPY');
    expect(home.body).toContain('data-country="US"');
    expect(home.body).toContain('data-quote="JPY"');
    expect(home.body).toContain('not personal financial advice');
    expect(home.body).not.toContain('Bloomberg');
    expect(home.body).not.toContain('create an account');
    expect(favoritesClientScript).toContain('localStorage');
    expect(favoritesClientScript).toContain("/country/'+encodeURIComponent(code)");
    expect(favoritesClientScript).toContain("nameLink.href=countryHref");
    expect(favoritesClientScript).toContain("'See rates for '+(entry.name||code)+' together'");
    expect(favoritesClientScript).toContain('Open a followed country name to see that country’s mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power together');
    expect(favoritesClientScript).toContain('button.unfollow');
    expect(favoritesClientScript).toContain("button.className='unfollow'");
    expect(favoritesClientScript).toContain("'Unfollow '+(entry.name||code)");
    expect(favoritesClientScript).toContain("'Unfollow '+code");
    expect(favoritesClientScript).toContain('currencies:current.currencies.filter(item=>item!==code)');
    expect(favoritesClientScript).toContain('countries:current.countries.filter(item=>item!==code)');
    expect(favoritesClientScript).toContain('Each remaining figure still shows its source, date, and latest change');
    expect(favoritesClientScript).toContain('figure.change');
    expect(favoritesClientScript).toContain('figure.source');
    expect(favoritesClientScript).toContain('figure.date');
    expect(favoritesClientScript).not.toContain('fetch(');

    const japan = await app.inject({ url: '/?q=Japan' });
    expect(japan.body).toContain('Follow Japan');
    expect(japan.body).toContain('What 1 US dollar is worth here');

    const rate = await app.inject({ url: '/rates/mortgage/freddie-mac/US/30-year-fixed-rate-mortgage' });
    expect(rate.body).toContain('Follow United States');
    expect(rate.body).toContain('lender survey');

    const fx = await app.inject({ url: '/rates/fx/federal-reserve/USD/JPY' });
    expect(fx.statusCode).toBe(200);
    expect(fx.body).toContain('Follow USD');
    expect(fx.body).toContain('Follow JPY');

    const dollar = await app.inject({ url: '/dollar' });
    expect(dollar.body).toContain('Follow Japan');
    expect(dollar.body).toContain('/#favorites');

    const compare = await app.inject({ url: '/compare?kind=mortgages&c1=US&c2=GB' });
    expect(compare.body).toContain('Follow United States');
    expect(compare.body).toContain('Follow United Kingdom');

    const convert = await app.inject({ url: '/convert?amount=100&from=USD&to=EUR' });
    expect(convert.body).toContain('Follow USD');
    expect(convert.body).toContain('Follow EUR');
    const compareFx = await app.inject({ url: '/compare?kind=currencies&base=USD&currencies=EUR,JPY' });
    expect(compareFx.body).toContain('Follow USD');
    expect(compareFx.body).toContain('Follow EUR');

    const payment = await app.inject({ url: '/payment?country=US' });
    expect(payment.body).toContain('Follow United States');
    expect(payment.body).toContain('lender survey');

    const country = await app.inject({ url: '/country/JP' });
    expect(country.body).toContain('Follow Japan');
    expect(country.body).toContain('Follow this country');
    expect(country.body).toContain('Favorites stay in this browser. No account is needed.');
    expect(country.body).toContain('data-followed-label="unfollow"');
    expect(country.body).toContain('id="follow-status"');
    expect(country.body).toContain('year over year');
    expect(country.body).toContain('not a precise personal budget');
    await app.close();
  });

  it('lets someone open a followed country page with its figures shown together', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const catalog = favoritesCatalog(snapshots());
    const japan = catalog.countries.find((entry) => entry.code === 'JP');
    const unitedStates = catalog.countries.find((entry) => entry.code === 'US');
    expect(japan?.name).toBe('Japan');
    expect(unitedStates?.mortgage?.source).toBeTruthy();
    expect(unitedStates?.mortgage?.date).toBeTruthy();
    expect(japan?.inflation?.source).toBeTruthy();
    expect(japan?.inflation?.date).toBeTruthy();
    expect(japan?.cost?.source).toBeTruthy();
    expect(japan?.cost?.date).toBeTruthy();
    expect(japan?.cost?.label).toContain('not a precise personal budget');

    const home = await app.inject({ url: '/' });
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain('Your favorites');
    expect(home.body).toContain('id="favorites-list"');
    expect(home.body).toContain('"code":"JP"');
    expect(home.body).toContain('"code":"US"');
    expect(home.body).toContain(japan!.inflation!.source);
    expect(home.body).toContain(japan!.inflation!.date);
    expect(home.body).toContain(japan!.cost!.source);
    expect(home.body).toContain(japan!.cost!.date);
    expect(home.body).toContain(unitedStates!.mortgage!.source);
    expect(home.body).toContain(unitedStates!.mortgage!.date);
    expect(favoritesClientScript).toContain("const countryHref=safeHref('/country/'+encodeURIComponent(code))");
    expect(favoritesClientScript).toContain('nameLink.href=countryHref');
    expect(favoritesClientScript).toContain('search.href=countryHref');
    expect(favoritesClientScript).toContain("'See rates for '+(entry.name||code)+' together'");
    expect(favoritesClientScript).toContain('figure.source');
    expect(favoritesClientScript).toContain('figure.date');
    expect(favoritesClientScript).not.toContain('See all rates for');
    expect(favoritesClientScript).not.toContain('fetch(');
    expect(home.body).toContain('copy the followed figures as plain text');
    expect(home.body).toContain('id="favorites-copy"');
    expect(home.body).toContain('data-favorites-copy-button');
    expect(home.body).toContain('id="favorites-figures-text"');

    const usPage = await app.inject({ url: '/country/US' });
    const usMortgage = mortgageQuotes(loadMortgageSnapshot()).find((quote) => quote.country === 'US' && quote.term_months === 360)!;
    const usInflation = inflationQuotes(loadInflationSnapshot()).find((quote) => quote.country === 'US' && quote.source === 'oecd')!;
    const usCost = costOfLivingQuotes(loadCostOfLivingSnapshot()).find((quote) => quote.country === 'US' && quote.source === 'world-bank')!;
    expect(usPage.statusCode).toBe(200);
    expect(usPage.body).toContain('United States');
    expect(usPage.body).toContain('Mortgage rates');
    expect(usPage.body).toContain('Exchange rate against the US dollar');
    expect(usPage.body).toContain('Inflation');
    expect(usPage.body).toContain('Cost of living');
    expect(usPage.body).toContain('What one US dollar is worth here');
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

    const japanPage = await app.inject({ url: '/country/JP' });
    const japanInflation = inflationQuotes(loadInflationSnapshot()).find((quote) => quote.country === 'JP' && quote.source === 'oecd')!;
    const japanCost = costOfLivingQuotes(loadCostOfLivingSnapshot()).find((quote) => quote.country === 'JP' && quote.source === 'world-bank')!;
    const japanFx = exchangeQuotes(loadFxSnapshot()).find((quote) => (quote.base === 'USD' && quote.quote === 'JPY') || (quote.base === 'JPY' && quote.quote === 'USD'))!;
    expect(japanPage.statusCode).toBe(200);
    expect(japanPage.body).toContain('Japan');
    expect(japanPage.body).toContain('No stored official mortgage rate is available for Japan');
    expect(japanPage.body).toContain('PriceMCP does not invent a missing figure');
    expect(japanPage.body).toContain('USD → JPY');
    expect(japanPage.body).toContain(japanFx.source_name);
    expect(japanPage.body).toContain(new Date(japanFx.observed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
    expect(japanPage.body).toContain(japanInflation.measure);
    expect(japanPage.body).toContain('year over year');
    expect(japanPage.body).toContain(japanInflation.source_name);
    expect(japanPage.body).toContain(japanCost.measure);
    expect(japanPage.body).toContain(`year ${japanCost.period}`);
    expect(japanPage.body).toContain(japanCost.source_name);
    expect(japanPage.body).toContain('What one US dollar is worth here');
    expect(japanPage.body).toContain('not a precise personal budget');
    expect(japanPage.body).not.toContain('Freddie Mac');

    const germanyPage = await app.inject({ url: '/country/DE' });
    const germanMortgage = mortgageQuotes(loadMortgageSnapshot()).find((quote) => quote.country === 'DE')!;
    expect(germanyPage.statusCode).toBe(200);
    expect(germanyPage.body).toContain('Germany');
    expect(germanyPage.body).toContain(germanMortgage.source_name);
    expect(germanyPage.body).toContain('national average');
    expect(germanyPage.body).toContain(germanMortgage.measure);

    const yen = catalog.currencies.find((entry) => entry.code === 'JPY');
    expect(yen?.usd?.source).toBeTruthy();
    expect(yen?.usd?.date).toBeTruthy();
    expect(favoritesClientScript).toContain("search.href='/?q='+encodeURIComponent(code)");
    expect(favoritesClientScript).not.toContain("search.href='/country/'+encodeURIComponent(code)");
    await app.close();
  });

  it('lets people copy the followed figures as plain text, including source, date, and what each figure measures', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const catalog = favoritesCatalog(snapshots());
    const unitedStates = catalog.countries.find((entry) => entry.code === 'US')!;
    const japan = catalog.countries.find((entry) => entry.code === 'JP')!;
    const yen = catalog.currencies.find((entry) => entry.code === 'JPY')!;

    const followedText = favoritesFiguresPlainText(catalog, { countries: ['US', 'JP'], currencies: ['JPY'] });
    expect(followedText).toContain('Followed countries and currencies — official published figures');
    expect(followedText).toContain('United States');
    expect(followedText).toContain('Japan');
    expect(followedText).toContain('JPY');
    expect(followedText).toContain(`Figure: ${unitedStates.mortgage!.value}`);
    expect(followedText).toContain(`What this measures: ${unitedStates.mortgage!.label}`);
    expect(followedText).toContain('lender survey');
    expect(followedText).toContain('fixed');
    expect(followedText).toContain('not a central-bank policy rate');
    expect(followedText).toContain(`Source: ${unitedStates.mortgage!.source}`);
    expect(followedText).toContain(`Date: ${unitedStates.mortgage!.date}`);
    expect(followedText).toContain(`What this measures: ${unitedStates.inflation!.label}`);
    expect(followedText).toContain('year over year');
    expect(followedText).toContain(`Source: ${unitedStates.inflation!.source}`);
    expect(followedText).toContain(`Date: ${unitedStates.inflation!.date}`);
    expect(followedText).toContain('Cost of living');
    expect(followedText).toContain(`Figure: ${japan.cost!.value}`);
    expect(followedText).toContain(`What this measures: ${japan.cost!.label}`);
    expect(followedText).toContain('not a precise personal budget');
    expect(followedText).toContain(`Source: ${japan.cost!.source}`);
    expect(followedText).toContain(`Date: ${japan.cost!.date}`);
    expect(japan.cost!.label).toContain('year ');
    expect(followedText).toContain(`What this measures: ${yen.usd!.label}`);
    expect(followedText).toContain(`Source: ${yen.usd!.source}`);
    expect(followedText).toContain(`Date: ${yen.usd!.date}`);
    expect(followedText).toContain('quoted conversion, not a bank’s customer price');
    expect(followedText).toContain('not personal financial advice');
    expect(followedText).not.toContain('Bloomberg');
    const usIndex = followedText.indexOf('\nUnited States\n');
    const japanIndex = followedText.indexOf('\nJapan\n');
    expect(usIndex).toBeGreaterThan(-1);
    expect(japanIndex).toBeGreaterThan(usIndex);

    const japanBlock = followedText.slice(japanIndex, followedText.indexOf('\nJPY'));
    expect(japanBlock).toContain('No stored official mortgage rate is available for Japan');
    expect(japanBlock).toContain('PriceMCP does not invent missing rates');
    expect(japanBlock).not.toMatch(/Mortgage rate\nFigure: /);
    expect(japan?.mortgage).toBeNull();

    const missingCatalog = {
      countries: [{ code: 'JP', name: 'Japan', mortgage: null, inflation: null, cost: null }],
      currencies: [{ code: 'JPY', name: 'Japanese yen', usd: null }]
    };
    const missingText = favoritesFiguresPlainText(missingCatalog, { countries: ['JP'], currencies: ['JPY'] });
    expect(missingText).toContain('No stored official mortgage rate is available for Japan');
    expect(missingText).toContain('No stored official inflation figure is available for Japan');
    expect(missingText).toContain('No stored cost-of-living figure is available for Japan');
    expect(missingText).toContain('PriceMCP does not invent one');
    expect(missingText).toContain('No stored official US dollar quote is available for JPY');
    expect(missingText).toContain('PriceMCP does not invent missing rates');
    expect(missingText).not.toMatch(/Figure: /);
    expect(missingText).not.toMatch(/Source: /);

    const emptyText = favoritesFiguresPlainText(catalog, emptyFavorites());
    expect(emptyText).toContain('No countries or currencies are followed in this browser');
    expect(emptyText).toContain('PriceMCP does not invent a followed list');
    expect(emptyText).not.toContain('United States');

    const home = await app.inject({ url: '/' });
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain('Copy these figures');
    expect(home.body).toContain('Copy figures');
    expect(home.body).toContain('id="favorites-copy"');
    expect(home.body).toContain('data-favorites-copy');
    expect(home.body).toContain('data-favorites-copy-button');
    expect(home.body).toContain('id="favorites-figures-text"');
    expect(home.body).toContain('aria-live="polite"');
    expect(home.body).toContain('If a figure is missing, the copied text says so instead of inventing one');
    expect(favoritesClientScript).toContain('followedPlainText');
    expect(favoritesClientScript).toContain('favorites-figures-text');
    expect(favoritesClientScript).toContain('navigator.clipboard.writeText');
    expect(favoritesClientScript).toContain('No stored official mortgage rate is available for ');
    expect(favoritesClientScript).toContain('No stored official inflation figure is available for ');
    expect(favoritesClientScript).toContain('No stored cost-of-living figure is available for ');
    expect(favoritesClientScript).toContain('PriceMCP does not invent one');
    expect(favoritesClientScript).toContain('No stored official US dollar quote is available for ');
    expect(favoritesClientScript).toContain('What this measures: ');
    expect(favoritesClientScript).toContain('Source: ');
    expect(favoritesClientScript).toContain('Date: ');
    expect(favoritesClientScript).toContain('not a central-bank policy rate');
    expect(favoritesClientScript).toContain('not a precise personal budget');
    expect(favoritesClientScript).not.toContain('fetch(');
    expect(home.body).not.toContain('Bloomberg');
    await app.close();
  });

  it('says plainly when a followed country has no stored cost-of-living figure, and keeps measure, year, and source when one is shown', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const data = snapshots();
    const catalog = favoritesCatalog(data);
    const southSudan = catalog.countries.find((entry) => entry.code === 'SS');
    const venezuela = catalog.countries.find((entry) => entry.code === 'VE');
    const japan = catalog.countries.find((entry) => entry.code === 'JP');
    const unitedStates = catalog.countries.find((entry) => entry.code === 'US');
    const japanCost = costOfLivingQuotes(data.costOfLiving).find((quote) => quote.country === 'JP')!;
    const usCost = costOfLivingQuotes(data.costOfLiving).find((quote) => quote.country === 'US')!;

    expect(costOfLivingQuotes(data.costOfLiving).some((quote) => quote.country === 'SS')).toBe(false);
    expect(costOfLivingQuotes(data.costOfLiving).some((quote) => quote.country === 'VE')).toBe(false);
    expect(southSudan?.name).toBe('South Sudan');
    expect(venezuela?.name).toBe('Venezuela, RB');
    expect(southSudan?.cost).toBeNull();
    expect(venezuela?.cost).toBeNull();
    expect(southSudan?.inflation?.source).toBeTruthy();
    expect(japan?.cost?.label).toContain(japanCost.measure);
    expect(japan?.cost?.label).toContain(`year ${japanCost.period}`);
    expect(japan?.cost?.source).toBe(japanCost.source_name);
    expect(japan?.cost?.label).toContain('not a precise personal budget');
    expect(unitedStates?.cost?.label).toContain(usCost.measure);
    expect(unitedStates?.cost?.label).toContain(`year ${usCost.period}`);
    expect(unitedStates?.cost?.source).toBe(usCost.source_name);
    expect(unitedStates?.cost?.label).toContain('not a precise personal budget');

    const missingText = favoritesFiguresPlainText(catalog, { countries: ['SS', 'VE', 'JP'], currencies: [] });
    expect(missingText).toContain('South Sudan');
    expect(missingText).toContain('No stored cost-of-living figure is available for South Sudan');
    expect(missingText).toContain('No stored cost-of-living figure is available for Venezuela, RB');
    expect(missingText).toContain('PriceMCP does not invent one');
    expect(missingText).toContain('Cost of living');
    expect(missingText).toContain(`What this measures: ${japan!.cost!.label}`);
    expect(missingText).toContain(`year ${japanCost.period}`);
    expect(missingText).toContain(`Source: ${japan!.cost!.source}`);
    expect(missingText).toContain('not a precise personal budget');
    expect(missingText).not.toContain('No stored cost-of-living figure is available for Japan');
    const southSudanBlock = missingText.slice(missingText.indexOf('\nSouth Sudan\n'), missingText.indexOf('\nVenezuela, RB\n'));
    expect(southSudanBlock).toContain('No stored cost-of-living figure is available for South Sudan');
    expect(southSudanBlock).not.toMatch(/Cost of living\nFigure: /);
    expect(southSudanBlock).not.toContain(japanCost.measure);

    const home = await app.inject({ url: '/' });
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain('Your favorites');
    expect(home.body).toContain('"code":"SS"');
    expect(home.body).toContain('"code":"VE"');
    expect(home.body).toContain('If a followed country has no stored cost-of-living figure, PriceMCP says so instead of inventing one');
    expect(home.body).toContain('When a cost-of-living figure is shown, it keeps the measure and year, its source, and the note that it is a national comparison, not a precise personal budget');
    expect(favoritesClientScript).toContain("addFigure(card,'Cost of living',entry.cost)");
    expect(favoritesClientScript).toContain('No stored cost-of-living figure is available for ');
    expect(favoritesClientScript).toContain('PriceMCP does not invent one');
    expect(favoritesClientScript).toContain('figure.label');
    expect(favoritesClientScript).toContain('figure.source');
    expect(favoritesClientScript).toContain('not a precise personal budget');
    expect(favoritesClientScript).not.toContain('No stored official cost-of-living figure is available');
    expect(favoritesClientScript).not.toContain('fetch(');
    expect(home.body).not.toContain('Bloomberg');
    expect(home.body).toContain('not personal financial advice');

    const southSudanPage = await app.inject({ url: '/country/SS' });
    expect(southSudanPage.statusCode).toBe(200);
    expect(southSudanPage.body).toContain('Follow South Sudan');
    expect(southSudanPage.body).toContain('No stored cost-of-living figure is available for South Sudan');
    await app.close();
  });
});
