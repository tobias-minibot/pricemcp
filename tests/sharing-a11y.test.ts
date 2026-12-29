import { describe, expect, it } from 'vitest';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';
import { loadCostOfLivingSnapshot } from '../src/cost-of-living-snapshot.js';
import { loadFxSnapshot } from '../src/fx-snapshot.js';
import { loadInflationSnapshot } from '../src/inflation-snapshot.js';
import { loadMortgageSnapshot } from '../src/mortgage-snapshot.js';
import { ratePath } from '../src/rate-history.js';
import { costOfLivingQuotes, exchangeQuotes, inflationQuotes, mortgageQuotes } from '../src/rates.js';
import { CONSUMER_PRODUCT_DESCRIPTION, CONSUMER_PRODUCT_TITLE } from '../src/consumer-chrome.js';

const setup = () => {
  const db = openDatabase(':memory:');
  seed(db);
  return db;
};

describe('sharing and accessibility', () => {
  it('gives the consumer product a title, description, and social preview image', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const home = await app.inject({ url: '/', headers: { host: 'pricemcp.test' } });
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain(`<title>${CONSUMER_PRODUCT_TITLE}</title>`);
    expect(home.body).toContain(`content="${CONSUMER_PRODUCT_DESCRIPTION}"`);
    expect(home.body).toContain('property="og:title"');
    expect(home.body).toContain('property="og:description"');
    expect(home.body).toContain('property="og:image"');
    expect(home.body).toContain('/og.png');
    expect(home.body).toContain('name="twitter:card" content="summary_large_image"');
    expect(home.body).toContain('rel="canonical"');
    expect(home.body).not.toMatch(/Bloomberg/i);

    const image = await app.inject({ url: '/og.png' });
    expect(image.statusCode).toBe(200);
    expect(image.headers['content-type']).toMatch(/image\/png/);
    expect(image.rawPayload.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    await app.close();
  });

  it('makes each official rate shareable by its own link', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const mortgage = mortgageQuotes(loadMortgageSnapshot()).find((quote) => quote.source === 'freddie-mac' && quote.term_months === 360)!;
    const fx = exchangeQuotes(loadFxSnapshot()).find((quote) => quote.base === 'USD' && quote.quote === 'JPY')!;
    const inflation = inflationQuotes(loadInflationSnapshot()).find((quote) => quote.country === 'US' && quote.source === 'oecd')!;
    const cost = costOfLivingQuotes(loadCostOfLivingSnapshot()).find((quote) => quote.country === 'JP' && quote.source === 'world-bank')!;

    for (const quote of [mortgage, fx, inflation, cost]) {
      const path = ratePath(quote);
      const page = await app.inject({ url: path, headers: { host: 'pricemcp.test' } });
      expect(page.statusCode).toBe(200);
      expect(page.body).toContain('Share this rate');
      expect(page.body).toContain('Copy link');
      expect(page.body).toContain(`data-share-url="${path}"`);
      expect(page.body).toContain(path);
      expect(page.body).toContain('property="og:image"');
      expect(page.body).toContain(quote.source_name);
      expect(page.body).toContain('Skip to content');
      expect(page.body).toContain('id="content"');
    }

    const mortgagePage = await app.inject({ url: ratePath(mortgage) });
    expect(mortgagePage.body).toContain('lender survey');
    expect(mortgagePage.body).toContain('not a central-bank policy rate');
    expect(mortgagePage.body).toContain('<caption');
    expect(mortgagePage.body).toContain('scope="col"');

    const inflationPage = await app.inject({ url: ratePath(inflation) });
    expect(inflationPage.body).toContain('year over year');

    const costPage = await app.inject({ url: ratePath(cost) });
    expect(costPage.body).toContain('not a precise personal budget');
    await app.close();
  });

  it('adds skip links, live status, and shareable tool pages without inventing rates', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const pages = ['/', '/country/JP', '/dollar', '/convert', '/payment', '/compare', '/guide', '/developer'];
    for (const url of pages) {
      const page = await app.inject({ url, headers: { host: 'pricemcp.test' } });
      expect(page.statusCode).toBe(200);
      expect(page.body).toContain('Skip to content');
      expect(page.body).toContain('id="content"');
      expect(page.body).toContain('property="og:title"');
      expect(page.body).toContain('/og.png');
      expect(page.body).toContain(':focus-visible');
    }

    const home = await app.inject({ url: '/' });
    expect(home.body).toContain('Share these rates');
    expect(home.body).toContain('aria-live="polite"');
    expect(home.body).toContain('id="rate-search"');

    const convert = await app.inject({ url: '/convert?amount=100&from=USD&to=EUR' });
    expect(convert.body).toContain('Share this conversion');
    expect(convert.body).toContain('Open a shareable link for this rate');

    const payment = await app.inject({ url: '/payment?country=US&amount=300000&years=30' });
    expect(payment.body).toContain('Share this estimate');
    expect(payment.body).toContain('Open a shareable link for this rate');

    const dollar = await app.inject({ url: '/dollar?amount=1' });
    expect(dollar.body).toContain('Share this page');
    expect(dollar.body).toContain('Open a shareable link for this figure');

    const compare = await app.inject({ url: '/compare?kind=mortgages&c1=US&c2=GB' });
    expect(compare.body).toContain('Share this comparison');
    expect(compare.body).toContain('Copy link');
    expect(compare.body).toContain('data-share-url="/compare?kind=mortgages&amp;c1=US&amp;c2=GB"');
    expect(compare.body).toContain('Each figure still shows its source, date, and what it measures.');
    await app.close();
  });
});
