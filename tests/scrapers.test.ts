import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { collectScraperRetailers, type ScraperTarget } from '../src/scrapers.js';

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
const html = () => fixture('brightdata-product.html');
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const target = (overrides: Partial<ScraperTarget> = {}): ScraperTarget => ({
  merchant_id: 'walmart',
  merchant_name: 'Walmart',
  url: 'https://www.walmart.com/ip/example',
  expected_product_id: 'apple-macbook-air-m5-13-16-512',
  source_product_id: 'TEST-SKU',
  accepted_sellers: ['Example Electronics'],
  ...overrides
});

afterEach(() => vi.unstubAllGlobals());

describe('multi-provider scraper collector', () => {
  it('extracts a verified Nimble HTML offer and sends a Bearer token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ status: 'success', data: { html: html() } }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await collectScraperRetailers([target()], { nimbleKey: 'nimble-test', webcrawlKey: '', exaKey: '' });
    expect(result.status).toBe('success');
    expect(result.matched_products).toBe(1);
    expect(result.observations[0]).toMatchObject({ collection_status: 'success', matched_product_id: 'apple-macbook-air-m5-13-16-512', raw_price: '$1099.00' });
    expect((result.observations[0]!.raw_payload as any).provider).toBe('nimble');
    expect(fetchMock).toHaveBeenCalledWith('https://api.nimbleway.com/v2/extract', expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ authorization: 'Bearer nimble-test' })
    }));
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toMatchObject({ url: target().url, formats: ['html'] });
  });

  it('falls back to WebCrawl markdown when Nimble extraction fails', async () => {
    const markdown = 'Apple MacBook Air 13-inch M5 16GB Memory 512GB SSD\n$1099.00\nIn stock\nSold by Example Electronics\nSKU TEST-SKU';
    const fetchMock = vi.fn(async (input: any, _init?: any) => {
      const url = String(input);
      if (url.includes('nimbleway.com')) return json({ error: 'upstream' }, 502);
      if (url.includes('webcrawl.app')) return json({ success: true, markdown });
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await collectScraperRetailers([target({
      markdown_patterns: {
        title: '(Apple MacBook Air 13-inch M5 16GB Memory 512GB SSD)',
        price: '\\$([0-9.]+)',
        availability: '(In stock)',
        seller: 'Sold by ([^\\n]+)',
        sku: 'SKU ([A-Z0-9-]+)'
      }
    })], { nimbleKey: 'nimble-test', webcrawlKey: 'webcrawl-test', exaKey: '' });
    expect(result.status).toBe('success');
    expect(result.observations[0]?.collection_status).toBe('success');
    expect((result.observations[0]!.raw_payload as any).provider).toBe('webcrawl');
    expect(fetchMock.mock.calls.map(call => String(call[0]))).toEqual([
      'https://api.nimbleway.com/v2/extract',
      'https://webcrawl.app/v1/scrape'
    ]);
    expect(fetchMock.mock.calls[1]![1]).toEqual(expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ authorization: 'Bearer webcrawl-test' })
    }));
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]!.body))).toMatchObject({ url: target().url });
  });

  it('skips collection cleanly when both scraper keys are absent', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const result = await collectScraperRetailers([target()], { nimbleKey: '', webcrawlKey: '', exaKey: 'exa-test', discover: true });
    expect(result.status).toBe('success');
    expect(result.observations).toHaveLength(0);
    expect(result.errors[0]).toContain('scraper collection skipped');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a mismatched retailer SKU without accepting an offer', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ status: 'success', data: { html: html() } })));
    const result = await collectScraperRetailers([target({ source_product_id: 'OTHER-SKU' })], { nimbleKey: 'nimble-test', webcrawlKey: '', exaKey: '' });
    expect(result.status).toBe('failed');
    expect(result.observations).toHaveLength(0);
    expect(result.errors[0]).toContain('Rejected retailer SKU');
  });

  it('rejects an unapproved seller of record', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ status: 'success', data: { html: html().replace('Example Electronics', 'Unknown Marketplace LLC') } })));
    const result = await collectScraperRetailers([target()], { nimbleKey: 'nimble-test', webcrawlKey: '', exaKey: '' });
    expect(result.status).toBe('failed');
    expect(result.matched_products).toBe(0);
    expect(result.observations[0]?.collection_status).toBe('rejected_policy');
    expect(result.errors[0]).toContain('Rejected seller of record');
  });

  it('accepts a discovered Exa candidate only after the same SKU and seller checks pass', async () => {
    const discoveredHtml = html().replaceAll('Example Electronics', 'Target').replace('TEST-SKU', 'TARGET-SKU');
    const fetchMock = vi.fn(async (input: any, init?: any) => {
      const url = String(input);
      if (url.includes('exa.ai')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        const match = String(body.query).includes('MacBook Air M5 13-inch 16GB/512GB') && (body.includeDomains || []).includes('target.com');
        return json({ results: match ? [{ url: 'https://www.target.com/p/macbook-air-m5/-/A-123' }] : [] });
      }
      if (url.includes('nimbleway.com')) {
        const requested = JSON.parse(String(init?.body ?? '{}')).url;
        if (String(requested).includes('walmart.com')) return json({ status: 'success', data: { html: html() } });
        return json({ status: 'success', data: { html: discoveredHtml } });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await collectScraperRetailers([target()], {
      nimbleKey: 'nimble-test', webcrawlKey: '', exaKey: 'exa-test', discover: true
    });
    const discovered = result.observations.find(item => item.merchant_id === 'target');
    expect(discovered).toMatchObject({ collection_status: 'success', matched_product_id: 'apple-macbook-air-m5-13-16-512', source_product_id: 'TARGET-SKU' });
    expect((discovered!.raw_payload as any).discovered).toBe(true);
    expect(fetchMock.mock.calls.some(call => String(call[0]).includes('api.exa.ai/search'))).toBe(true);
  });

  it('does not accept a discovered candidate whose seller is not approved', async () => {
    const discoveredHtml = html().replaceAll('Example Electronics', 'Unknown Marketplace LLC').replace('TEST-SKU', 'TARGET-SKU');
    const fetchMock = vi.fn(async (input: any, init?: any) => {
      const url = String(input);
      if (url.includes('exa.ai')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        const match = String(body.query).includes('MacBook Air M5 13-inch 16GB/512GB') && (body.includeDomains || []).includes('target.com');
        return json({ results: match ? [{ url: 'https://www.target.com/p/macbook-air-m5/-/A-123' }] : [] });
      }
      if (url.includes('nimbleway.com')) {
        const requested = JSON.parse(String(init?.body ?? '{}')).url;
        if (String(requested).includes('walmart.com')) return json({ status: 'success', data: { html: html() } });
        return json({ status: 'success', data: { html: discoveredHtml } });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await collectScraperRetailers([target()], {
      nimbleKey: 'nimble-test', webcrawlKey: '', exaKey: 'exa-test', discover: true
    });
    const discovered = result.observations.find(item => item.merchant_id === 'target');
    expect(discovered?.collection_status).toBe('rejected_policy');
    expect(result.errors.some(error => error.includes('Rejected seller of record'))).toBe(true);
  });
});
