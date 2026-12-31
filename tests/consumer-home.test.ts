import { describe, expect, it } from 'vitest';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';

const setup = () => {
  const db = openDatabase(':memory:');
  seed(db);
  return db;
};

describe('consumer rates home screen', () => {
  it('replaces the Apple homepage with official worldwide rates, sources, and dates', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const page = await app.inject({ url: '/' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('What your $100 is worth around the world.');
    expect(page.body).toContain('Search a country or currency');
    expect(page.body).toContain('Mortgage rates');
    expect(page.body).toContain('Exchange rates');
    expect(page.body).toContain('Inflation');
    expect(page.body).toContain('Cost of living');
    expect(page.body).toContain('What $100 is worth in purchasing power');
    expect(page.body).toContain('Convert currency');
    expect(page.body).toContain('30-year fixed-rate mortgage');
    expect(page.body).toContain('Browse all mortgage rates by country');
    expect(page.body).toContain('Countries are listed A to Z, without ranking one above another');
    expect(page.body).toContain('not a precise personal budget');
    expect(page.body).toContain('lender survey');
    expect(page.body).toContain('Freddie Mac');
    expect(page.body).toContain('not central-bank policy rates');
    expect(page.body).toContain('USD → JPY');
    expect(page.body).toContain('What this measures');
    expect(page.body).toContain('year over year');
    expect(page.body).toContain('What 1 US dollar is worth here');
    expect(page.body).toContain('href="/dollar"');
    expect(page.body).toContain('href="/convert"');
    expect(page.body).toContain('href="/payment"');
    expect(page.body).toContain('href="/compare"');
    expect(page.body).toContain('href="/guide"');
    expect(page.body).toContain('What the labels mean');
    expect(page.body).toContain('Compare countries');
    expect(page.body).toContain('Your favorites');
    expect(page.body).toContain('Follow a country or currency to see it first when you come back');
    expect(page.body).toContain('Open a followed country to see its mortgage rates, exchange rate against the US dollar, inflation, cost of living, and what one US dollar is worth there in purchasing power together');
    expect(page.body).toContain('unfollow one country or currency without clearing the rest');
    expect(page.body).toContain('copy the followed figures as plain text');
    expect(page.body).toContain('id="favorites-copy"');
    expect(page.body).toContain('previous published observation');
    expect(page.body).toContain('pricemcp-favorites-v1');
    expect(page.body).toContain('Follow United States');
    expect(page.body).toContain('Follow JPY');
    expect(page.body).toContain('See how this rate has changed');
    expect(page.body).toContain('/rates/mortgage/freddie-mac/US/30-year-fixed-rate-mortgage');
    expect(page.body).toContain('Convert currency');
    expect(page.body).toContain('Mortgage payment');
    expect(page.body).toContain('What a dollar is worth');
    expect(page.body).toContain('href="/country/US"');
    expect(page.body).toContain('See rates for United States together');
    expect(page.body).toContain('not a precise personal budget');
    expect(page.body).toContain('not personal financial advice');
    expect(page.body).not.toContain('What do you need?');
    expect(page.body).not.toContain('Apple prices,');
    expect(page.body).not.toContain('Live MCP activity');
    await app.close();
  });

  it('lets a visitor search for a country or currency and keeps source and date on each match', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const japan = await app.inject({ url: '/?q=Japan' });
    expect(japan.statusCode).toBe(200);
    expect(japan.body).toContain('Japan');
    expect(japan.body).toContain('href="/country/JP"');
    expect(japan.body).toContain('Open one country to see its rates together');
    expect(japan.body).toContain('USD → JPY');
    expect(japan.body).toContain('What 1 US dollar is worth here');
    expect(japan.body).toContain('What this measures');
    expect(japan.body).not.toContain('data-country="US"');
    expect(japan.body).not.toContain('>United States<');

    const euro = await app.inject({ url: '/?q=EUR' });
    expect(euro.statusCode).toBe(200);
    expect(euro.body).toContain('EUR');
    expect(euro.body).toMatch(/Federal Reserve|European Central Bank|Bank of Canada/);
    expect(euro.body).not.toContain('data-country="JP"');

    const missing = await app.inject({ url: '/?q=Narnia' });
    expect(missing.body).toContain('No official rates matched “Narnia”');
    expect(missing.body).toContain('No mortgage rates matched');
    expect(missing.body).toContain('No exchange rates matched');
    expect(missing.body).toContain('No inflation figures matched');
    expect(missing.body).toContain('No cost-of-living figures matched');
    expect(missing.body).not.toContain('Showing official rates that match “Narnia”');

    const partial = await app.inject({ url: '/?q=Jap' });
    expect(partial.statusCode).toBe(200);
    expect(partial.body).toContain('Japan');
    expect(partial.body).toContain('What 1 US dollar is worth here');
    await app.close();
  });

  it('keeps the old Apple storefront on a secondary route', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const home = await app.inject({ url: '/' });
    expect(home.body).not.toContain('href="/apple"');
    expect(home.body).not.toContain('href="/cheap-apples"');
    expect(home.body).not.toContain('font-family:Georgia');
    expect(home.body).toContain('#5b4dff');
    const apple = await app.inject({ url: '/apple' });
    expect(apple.statusCode).toBe(200);
    expect(apple.body).toContain('What do you need?');
    const storefront = await app.inject({ url: '/cheap-apples' });
    expect(storefront.statusCode).toBe(200);
    expect(storefront.body).toContain('Cheap Apples');
    await app.close();
  });
});
