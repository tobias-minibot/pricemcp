import { describe, expect, it } from 'vitest';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';
import { RATE_GUIDE_DESCRIPTION, RATE_GUIDE_PATH, RATE_GUIDE_TITLE, rateGuidePage } from '../src/rate-guide.js';
import { loadMortgageSnapshot } from '../src/mortgage-snapshot.js';
import { mortgageQuotes } from '../src/rates.js';
import { ratePath } from '../src/rate-history.js';

const setup = () => {
  const db = openDatabase(':memory:');
  seed(db);
  return db;
};

describe('plain-language rate label guide', () => {
  it('explains the labels already shown on rates without giving personal financial advice', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const page = await app.inject({ url: RATE_GUIDE_PATH, headers: { host: 'pricemcp.test' } });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain(`<title>${RATE_GUIDE_TITLE}</title>`);
    expect(page.body).toContain(RATE_GUIDE_DESCRIPTION);
    expect(page.body).toContain('What the rate labels mean.');
    expect(page.body).toContain('Fixed');
    expect(page.body).toContain('Variable');
    expect(page.body).toContain('National average');
    expect(page.body).toContain('lender offer');
    expect(page.body).toContain('Headline CPI year over year');
    expect(page.body).toContain('Purchasing-power parity price level');
    expect(page.body).toContain('not a precise personal budget');
    expect(page.body).toContain('central-bank policy rate');
    expect(page.body).toContain('not personal financial advice');
    expect(page.body).toContain('does not tell you which loan, currency, or country to choose');
    expect(page.body).toContain('Skip to content');
    expect(page.body).toContain('id="content"');
    expect(page.body).toContain('property="og:title"');
    expect(page.body).not.toMatch(/Bloomberg/i);
    expect(page.body).not.toMatch(/you should (buy|borrow|choose|invest)/i);
    await app.close();
  });

  it('is reachable from the rates home screen, a country page, and a shareable rate page', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const home = await app.inject({ url: '/' });
    expect(home.body).toContain('href="/guide"');
    expect(home.body).toContain('What the labels mean');
    expect(home.body).toContain('href="/guide#mortgages"');
    expect(home.body).toContain('href="/guide#inflation"');
    expect(home.body).toContain('href="/guide#cost-of-living"');

    const country = await app.inject({ url: '/country/US' });
    expect(country.body).toContain('href="/guide"');
    expect(country.body).toContain('what the rate labels mean');

    const mortgage = mortgageQuotes(loadMortgageSnapshot()).find((quote) => quote.source === 'freddie-mac' && quote.term_months === 360)!;
    const rate = await app.inject({ url: ratePath(mortgage) });
    expect(rate.body).toContain('What these labels mean');
    expect(rate.body).toContain('href="/guide#mortgages"');

    const dollar = await app.inject({ url: '/dollar' });
    expect(dollar.body).toContain('href="/guide#cost-of-living"');

    const payment = await app.inject({ url: '/payment' });
    expect(payment.body).toContain('href="/guide#mortgages"');
    await app.close();
  });

  it('renders the same guide from the page helper', () => {
    const html = rateGuidePage({ origin: 'https://pricemcp.test', path: '/guide' });
    expect(html).toContain('rel="canonical" href="https://pricemcp.test/guide"');
    expect(html).toContain('id="mortgages"');
    expect(html).toContain('id="inflation"');
    expect(html).toContain('id="cost-of-living"');
    expect(html).toContain('Annual average');
    expect(html).toContain('Official published exchange rate');
  });
});
