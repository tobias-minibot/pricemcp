import { describe, expect, it } from 'vitest';
import { loadCostOfLivingSnapshot } from '../src/cost-of-living-snapshot.js';
import { dollarWorthPage, parseDollarSort, parseUsdAmount, purchasingPowerWorth } from '../src/dollar-worth.js';
import { costOfLivingQuotes } from '../src/rates.js';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';

const setup = () => {
  const db = openDatabase(':memory:');
  seed(db);
  return db;
};

describe('dollar purchasing-power helpers', () => {
  it('parses a consumer dollar amount and rejects invented or unusable values', () => {
    expect(parseUsdAmount('')).toMatchObject({ amount: 1, valid: true });
    expect(parseUsdAmount('100')).toMatchObject({ amount: 100, valid: true });
    expect(parseUsdAmount('$1,250.50')).toMatchObject({ amount: 1250.5, valid: true });
    expect(parseUsdAmount('0').valid).toBe(false);
    expect(parseUsdAmount('-20').valid).toBe(false);
    expect(parseUsdAmount('lots').valid).toBe(false);
    expect(parseUsdAmount('1000000001').valid).toBe(false);
    expect(parseDollarSort('worth-desc')).toBe('worth-desc');
    expect(parseDollarSort('best-country')).toBe('name');
    expect(purchasingPowerWorth(100, 1.45)).toBeCloseTo(145, 10);
  });
});

describe('dollar worth consumer view', () => {
  it('lets a visitor enter a US dollar amount and see what it is worth in each country', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const snapshot = loadCostOfLivingSnapshot();
    const japan = costOfLivingQuotes(snapshot).find((quote) => quote.country === 'JP' && quote.source === 'world-bank');
    expect(japan).toBeTruthy();
    const page = await app.inject({ url: '/dollar?amount=100' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('See what your dollars are worth around the world.');
    expect(page.body).toContain('Amount in US dollars');
    expect(page.body).toContain('What this number means');
    expect(page.body).toContain('id="results"');
    expect(page.body).toContain('not a currency conversion');
    expect(page.body).toContain('$100.00 is worth $145.00 there compared with the United States');
    expect(page.body).toContain('not a precise personal budget');
    expect(page.body).toContain('not financial advice');
    expect(page.body).toContain('Japan');
    expect(page.body).toContain(`year ${japan!.period}`);
    expect(page.body).toContain(japan!.measure.split('. One US dollar is worth')[0]);
    expect(page.body).toContain(japan!.source_name);
    expect(page.body).toContain('$100.00 is worth this much here in purchasing power');
    const worth = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(100 * japan!.usd_purchasing_power);
    expect(page.body).toContain(worth);
    expect(page.body).toContain('No country or source is ranked above another');
    expect(page.body).not.toContain('Bloomberg');
    await app.close();
  });

  it('makes countries easy to browse, search, and sort without inventing missing figures', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const japan = await app.inject({ url: '/dollar?amount=50&q=Japan' });
    expect(japan.statusCode).toBe(200);
    expect(japan.body).toContain('Japan');
    expect(japan.body).toContain('$50.00 is worth this much here in purchasing power');
    expect(japan.body).not.toContain('>Germany<');
    expect(japan.body).not.toContain('>United States<');

    const decode = (value: string) => value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    const cardOrder = (html: string) => [...html.matchAll(/data-country="([^"]+)" data-code="[^"]+" data-source="([^"]+)"/g)].map((match) => `${decode(match[1]!)}|${decode(match[2]!)}`);
    const snapshot = loadCostOfLivingSnapshot();
    const sorted = await app.inject({ url: '/dollar?amount=1&sort=worth-desc' });
    expect(sorted.body).toContain('Purchasing power, high to low');
    expect(sorted.body).toContain('browse order, not a ranking');
    const byWorth = costOfLivingQuotes(snapshot).slice().sort((a, b) => b.usd_purchasing_power - a.usd_purchasing_power || a.country_name.localeCompare(b.country_name) || a.source.localeCompare(b.source));
    expect(cardOrder(sorted.body)).toEqual(byWorth.map((quote) => `${quote.country_name}|${quote.source}`));

    const named = await app.inject({ url: '/dollar?sort=name' });
    const byName = [...new Map(costOfLivingQuotes(snapshot).slice().sort((a, b) => a.country_name.localeCompare(b.country_name) || a.source.localeCompare(b.source) || a.period.localeCompare(b.period)).map((quote) => [quote.country, quote.country])).values()];
    const namedCodes = [...named.body.matchAll(/data-code="([^"]+)" data-source="/g)].map((match) => decode(match[1]!));
    expect(namedCodes).toEqual(byName);
    expect(named.body).toContain('Japan');
    expect((named.body.match(/data-code="JP" data-source="/g) || []).length).toBe(1);

    const missing = await app.inject({ url: '/dollar?q=Narnia' });
    expect(missing.body).toContain('No countries matched');

    const invalid = await app.inject({ url: '/dollar?amount=nope' });
    expect(invalid.body).toContain('Enter a dollar amount greater than zero');
    expect(invalid.body).toContain('Enter a valid dollar amount to see the purchasing-power value');
    expect(invalid.body).toContain('id="amount-error"');
    expect(invalid.body).toContain('action="/dollar"');
    expect(invalid.body).not.toContain('$1.00 is worth this much here in purchasing power');

    const empty = dollarWorthPage({ generated_at: '', quotes: [] }, { amount: '25' });
    expect(empty).toContain('PriceMCP does not invent missing figures');
    await app.close();
  });

  it('links the rates home screen to the dollar-worth view', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const home = await app.inject({ url: '/' });
    expect(home.body).toContain('href="/dollar"');
    expect(home.body).toContain('href="/convert"');
    expect(home.body).toContain('What a dollar is worth');
    await app.close();
  });
});
