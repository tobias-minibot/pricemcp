import { describe, expect, it } from 'vitest';
import { openDatabase, seed } from '../src/db.js';
import { buildApp } from '../src/server.js';

const setup = () => {
  const db = openDatabase(':memory:');
  seed(db);
  return db;
};

describe('developer rates onboarding page', () => {
  it('shows how to connect over MCP and query the four official rate types', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const page = await app.inject({ url: '/developer' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Connect an agent to official rates.');
    expect(page.body).toContain('/mcp');
    expect(page.body).toContain('npm run mcp');
    expect(page.body).toContain('get_exchange_rates');
    expect(page.body).toContain('get_mortgage_rates');
    expect(page.body).toContain('get_inflation_rates');
    expect(page.body).toContain('get_cost_of_living');
    expect(page.body).toContain('&quot;base&quot;: &quot;USD&quot;, &quot;quote&quot;: &quot;JPY&quot;');
    expect(page.body).toContain('&quot;country&quot;: &quot;US&quot;, &quot;rate_type&quot;: &quot;fixed&quot;');
    expect(page.body).toContain('&quot;country&quot;: &quot;JP&quot;');
    expect(page.body).toContain('Copy');
    expect(page.body).toContain('Full MCP response');
    expect(page.body).toContain('overflow-wrap:anywhere');
    expect(page.body).toContain('not central-bank policy rates');
    expect(page.body).toContain('headline CPI year over year');
    expect(page.body).toContain('what one US dollar is worth in purchasing power');
    expect(page.body).toContain('not a precise personal budget');
    expect(page.body).toContain('not personal financial advice');
    expect(page.body).not.toContain('Watch the price layer work.');
    expect(page.body).not.toContain('Run live 5-store product query');
    expect(page.body).not.toContain('AirPods Pro 3');
    await app.close();
  });

  it('lists stored sources with attribution and terms, without inventing a missing source', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const page = await app.inject({ url: '/developer' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Sources and attribution');
    expect(page.body).toContain('Source: European Central Bank.');
    expect(page.body).toContain('Source: Freddie Mac Primary Mortgage Market Survey.');
    expect(page.body).toContain('Source: Bank of England, contains public sector information licensed under the Open Government Licence v3.0.');
    expect(page.body).toContain('Source: Office for National Statistics, licensed under the Open Government Licence v3.0.');
    expect(page.body).toContain('Source: World Bank.');
    expect(page.body).toContain('Source: Eurostat.');
    expect(page.body).toContain('without ranking one above another');
    expect(page.body).toContain('PriceMCP does not invent a missing rate');
    await app.close();
  });

  it('lets the public diagnostic bridge query stored rates over MCP', async () => {
    const app = buildApp(setup(), { readOnly: true });
    const fx = await app.inject({ method: 'POST', url: '/v1/mcp/invoke', payload: { tool: 'get_exchange_rates', arguments: { base: 'USD', quote: 'JPY' } } });
    expect(fx.statusCode).toBe(200);
    expect(fx.json().response.quotes.length).toBeGreaterThan(0);
    expect(fx.json().response.quotes.every((quote: any) => quote.source && quote.source_url && quote.observed_at && quote.terms && quote.attribution)).toBe(true);

    const mortgages = await app.inject({ method: 'POST', url: '/v1/mcp/invoke', payload: { tool: 'get_mortgage_rates', arguments: { country: 'US', rate_type: 'fixed' } } });
    expect(mortgages.statusCode).toBe(200);
    expect(mortgages.json().response.quotes.length).toBeGreaterThan(0);
    expect(mortgages.json().response.quotes.every((quote: any) => quote.measure && quote.rate_type && quote.source && quote.observed_at)).toBe(true);
    expect(mortgages.json().response.advice_boundary).toContain('not financial advice');

    const inflation = await app.inject({ method: 'POST', url: '/v1/mcp/invoke', payload: { tool: 'get_inflation_rates', arguments: { country: 'US' } } });
    expect(inflation.statusCode).toBe(200);
    expect(inflation.json().response.quotes.every((quote: any) => quote.measure && quote.period && quote.source && quote.published_at)).toBe(true);

    const cost = await app.inject({ method: 'POST', url: '/v1/mcp/invoke', payload: { tool: 'get_cost_of_living', arguments: { country: 'JP' } } });
    expect(cost.statusCode).toBe(200);
    expect(cost.json().response.quotes.length).toBeGreaterThan(0);
    expect(cost.json().response.quotes.every((quote: any) => Number.isFinite(quote.usd_purchasing_power) && quote.measure && quote.period)).toBe(true);
    expect(cost.json().response.advice_boundary).toContain('not a precise personal budget');

    const blocked = await app.inject({ method: 'POST', url: '/v1/mcp/invoke', payload: { tool: 'record_decision', arguments: {} } });
    expect(blocked.statusCode).toBe(400);
    await app.close();
  });
});
