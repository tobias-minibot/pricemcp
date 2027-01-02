import { existsSync, readFileSync } from 'node:fs';
import { catalog, merchants } from './catalog.js';
import {
  BRIGHTDATA_MARKDOWN_PREFIX,
  extractBrightDataProduct,
  isApprovedImplicitFirstParty,
  type BrightDataTarget
} from './brightdata.js';
import { matchProduct, parsePrice } from './normalize.js';
import type { CollectorResult, RawObservation } from './types.js';

export type ScraperTarget = BrightDataTarget;

export interface ScraperCollectOptions {
  nimbleKey?: string;
  webcrawlKey?: string;
  exaKey?: string;
  discover?: boolean;
  fetchImpl?: typeof fetch;
}

type ExtractedProduct = ReturnType<typeof extractBrightDataProduct>;

type FetchedDocument = {
  document: string;
  provider: 'nimble' | 'webcrawl';
};

const SOURCE = 'scrapers-retailers-us';
const METHOD = 'multi_provider_saved_rules';
const NIMBLE_EXTRACT_URL = 'https://api.nimbleway.com/v2/extract';
const WEBCRAWL_SCRAPE_URL = 'https://webcrawl.app/v1/scrape';
const EXA_SEARCH_URL = 'https://api.exa.ai/search';
const REQUEST_TIMEOUT_MS = 45_000;
const DISCOVERY_SEARCH_LIMIT = 8;
const DISCOVERY_RESULTS_PER_SEARCH = 5;

const DISCOVERY_MERCHANTS: Array<{
  merchant_id: string;
  merchant_name: string;
  hosts: string[];
  accepted_sellers: string[];
  allow_implicit_first_party?: boolean;
  pdp: RegExp;
}> = [
  { merchant_id: 'walmart', merchant_name: 'Walmart', hosts: ['walmart.com'], accepted_sellers: ['Walmart.com'], pdp: /walmart\.com\/ip\//i },
  { merchant_id: 'target', merchant_name: 'Target', hosts: ['target.com'], accepted_sellers: ['Target'], allow_implicit_first_party: true, pdp: /target\.com\/p\//i },
  { merchant_id: 'bh-photo', merchant_name: 'B&H Photo', hosts: ['bhphotovideo.com'], accepted_sellers: ['B&H Photo'], allow_implicit_first_party: true, pdp: /bhphotovideo\.com\/c\/product\//i },
  { merchant_id: 'adorama', merchant_name: 'Adorama', hosts: ['adorama.com'], accepted_sellers: ['Adorama'], pdp: /adorama\.com\/.+\/p\//i }
];

const asHtmlDocument = (value: string): string => {
  const start = value.indexOf('<'), end = value.lastIndexOf('>');
  if (start < 0 || end <= start) return '';
  return value.slice(start, end + 1);
};

const looksLikeHtml = (value: string): boolean => /<\/?[a-z][\s\S]*>/i.test(value);

async function readJson(response: Response): Promise<any> {
  const text = await response.text();
  try { return text ? JSON.parse(text) : {}; }
  catch { throw new Error(`Malformed JSON response (${text.length} bytes)`); }
}

export async function nimbleExtract(
  url: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  format: 'html' | 'markdown' = 'html'
): Promise<string> {
  const response = await fetchImpl(NIMBLE_EXTRACT_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ url, render: true, country: 'US', formats: [format] }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`Nimble HTTP ${response.status} ${response.statusText}`);
  const payload = await readJson(response);
  if (payload?.status && payload.status !== 'success') throw new Error(`Nimble extract status ${payload.status}`);
  const data = payload?.data ?? payload;
  if (format === 'markdown') {
    const markdown = String(data?.markdown ?? '').trim();
    if (markdown.length < 40) throw new Error(`Nimble returned a malformed short markdown response (${markdown.length} bytes)`);
    return `${BRIGHTDATA_MARKDOWN_PREFIX}${markdown}`;
  }
  const html = asHtmlDocument(String(data?.html ?? data?.content ?? ''));
  if (html.length < 500) throw new Error(`Nimble returned a malformed short HTML response (${html.length} bytes)`);
  return html;
}

export async function webcrawlScrape(
  url: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const response = await fetchImpl(WEBCRAWL_SCRAPE_URL, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
      'x-no-cache': 'true'
    },
    body: JSON.stringify({ url, onlyMainContent: false, timeout: 30_000 }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`WebCrawl HTTP ${response.status} ${response.statusText}`);
  const payload = await readJson(response);
  if (payload?.success === false) throw new Error(`WebCrawl scrape failed: ${payload?.error || payload?.message || 'unknown error'}`);
  const html = asHtmlDocument(String(payload?.html ?? payload?.data?.html ?? ''));
  if (html.length >= 500) return html;
  const markdown = String(payload?.markdown ?? payload?.data?.markdown ?? '').trim();
  if (markdown.length < 40) throw new Error(`WebCrawl returned a malformed short response (${markdown.length} bytes)`);
  return looksLikeHtml(markdown) ? asHtmlDocument(markdown) || markdown : `${BRIGHTDATA_MARKDOWN_PREFIX}${markdown}`;
}

export async function fetchRetailerDocument(
  url: string,
  keys: { nimbleKey?: string; webcrawlKey?: string },
  fetchImpl: typeof fetch = fetch
): Promise<FetchedDocument> {
  const errors: string[] = [];
  if (keys.nimbleKey) {
    try { return { document: await nimbleExtract(url, keys.nimbleKey, fetchImpl), provider: 'nimble' }; }
    catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
  }
  if (keys.webcrawlKey) {
    try { return { document: await webcrawlScrape(url, keys.webcrawlKey, fetchImpl), provider: 'webcrawl' }; }
    catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
  }
  throw new Error(errors.join('; ') || 'No scraper provider is configured');
}

export function loadScraperTargets(path = process.env.SCRAPER_TARGETS_FILE || ''): ScraperTarget[] {
  const candidates = [
    path,
    './config/scraper-retailers.json',
    process.env.BRIGHTDATA_TARGETS_FILE || '',
    './config/brightdata-retailers.json',
    './config/brightdata-retailers.example.json'
  ].filter(Boolean);
  const file = candidates.find(candidate => existsSync(candidate));
  if (!file) throw new Error('No scraper retailer target file found');
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(parsed?.targets)) throw new Error('Scraper target file must contain a targets array');
  return parsed.targets.filter((target: ScraperTarget) => target.url && target.expected_product_id);
}

function approvedHost(url: string, hosts: string[]): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return hosts.some(host => hostname === host || hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

function verifyExtractedOffer(extracted: ExtractedProduct, target: ScraperTarget): {
  exact: boolean;
  sellerAllowed: boolean;
  implicitFirstParty: boolean;
  conflictingSellers: string[];
  matchedConfidence: number;
  collectionStatus: RawObservation['collection_status'];
} {
  if (target.source_product_id) {
    if (!extracted.source_product_id || extracted.source_product_id.toLowerCase() !== target.source_product_id.trim().toLowerCase()) {
      throw new Error(`Rejected retailer SKU: expected ${target.source_product_id}, observed ${extracted.source_product_id || 'unknown'}`);
    }
  } else if (!extracted.source_product_id) {
    throw new Error('Rejected retailer SKU: discovered page did not expose an exact SKU');
  }
  const acceptedSellers = new Set(target.accepted_sellers.map(seller => seller.trim().toLowerCase()));
  const conflictingSellers = extracted.seller_candidates.filter(seller => !acceptedSellers.has(seller.toLowerCase()));
  const implicitFirstParty = !extracted.seller && conflictingSellers.length === 0 && isApprovedImplicitFirstParty(target);
  const sellerAllowed = conflictingSellers.length === 0 && (
    implicitFirstParty || acceptedSellers.has(extracted.seller.toLowerCase())
  );
  const matched = matchProduct(extracted.title, catalog), exact = matched.product?.id === target.expected_product_id;
  const collectionStatus = !exact ? 'unmatched' : !sellerAllowed ? 'rejected_policy' : extracted.available ? 'success' : 'unavailable';
  return { exact, sellerAllowed, implicitFirstParty, conflictingSellers, matchedConfidence: exact ? matched.confidence : 0, collectionStatus };
}

function observationFromExtraction(
  target: ScraperTarget,
  extracted: ExtractedProduct,
  provider: string,
  verified: ReturnType<typeof verifyExtractedOffer>
): RawObservation {
  return {
    source: SOURCE, source_method: METHOD, merchant_id: target.merchant_id,
    source_product_id: extracted.source_product_id || target.source_product_id,
    url: target.url, observed_at: new Date().toISOString(), title: extracted.title, raw_price: extracted.raw_price,
    currency: extracted.currency, price_minor: parsePrice(extracted.raw_price, extracted.currency), shipping_minor: null,
    available: extracted.available, condition: 'new', matched_product_id: verified.exact ? target.expected_product_id : null,
    match_confidence: verified.matchedConfidence, collection_status: verified.collectionStatus,
    raw_payload: {
      provider, merchant_name: target.merchant_name,
      seller_of_record: extracted.seller || (verified.implicitFirstParty ? target.merchant_name : null),
      seller_evidence: extracted.seller ? 'structured' : verified.implicitFirstParty ? 'retailer-owned-pdp-inferred' : 'missing',
      seller_candidates: extracted.seller_candidates, conflicting_sellers: verified.conflictingSellers,
      extraction_path: extracted.extraction_path, selector_repairs: extracted.selector_repairs,
      expected_product_id: target.expected_product_id, discovered: !target.source_product_id
    }
  };
}

async function extractTargetDocument(
  target: ScraperTarget,
  fetched: FetchedDocument,
  keys: { nimbleKey?: string; webcrawlKey?: string },
  fetchImpl: typeof fetch
): Promise<ExtractedProduct> {
  try {
    return extractBrightDataProduct(fetched.document, target);
  } catch (htmlError) {
    if (fetched.document.startsWith(BRIGHTDATA_MARKDOWN_PREFIX) || !target.markdown_patterns) throw htmlError;
    if (fetched.provider === 'nimble' && keys.nimbleKey) {
      const markdown = await nimbleExtract(target.url, keys.nimbleKey, fetchImpl, 'markdown');
      return extractBrightDataProduct(markdown, target);
    }
    throw htmlError;
  }
}

async function collectTarget(
  target: ScraperTarget,
  keys: { nimbleKey?: string; webcrawlKey?: string },
  fetchImpl: typeof fetch,
  observations: RawObservation[],
  errors: string[]
): Promise<void> {
  try {
    if (!catalog.some(product => product.id === target.expected_product_id)) throw new Error(`Unknown expected product ${target.expected_product_id}`);
    if (!merchants.some(merchant => merchant.id === target.merchant_id)) throw new Error(`Unknown merchant ${target.merchant_id}`);
    if (!Array.isArray(target.accepted_sellers) || !target.accepted_sellers.length) throw new Error('accepted_sellers must contain at least one seller of record');
    const fetched = await fetchRetailerDocument(target.url, keys, fetchImpl);
    const extracted = await extractTargetDocument(target, fetched, keys, fetchImpl);
    const verified = verifyExtractedOffer(extracted, target);
    observations.push(observationFromExtraction(target, extracted, fetched.provider, verified));
    if (!verified.sellerAllowed) errors.push(`${target.merchant_name} ${target.url}: Rejected seller of record or conflicting evidence: ${verified.conflictingSellers.join(', ') || extracted.seller || 'unknown'}`);
  } catch (error) {
    errors.push(`${target.merchant_name} ${target.url}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export async function searchExaRetailerUrls(
  query: string,
  includeDomains: string[],
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<string[]> {
  const response = await fetchImpl(EXA_SEARCH_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'x-api-key': apiKey },
    body: JSON.stringify({ query, includeDomains, numResults: DISCOVERY_RESULTS_PER_SEARCH, type: 'auto' }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`Exa HTTP ${response.status} ${response.statusText}`);
  const payload = await readJson(response);
  const results = Array.isArray(payload?.results) ? payload.results : [];
  return results.map((item: any) => String(item?.url ?? '').trim()).filter(Boolean);
}

export async function discoverMissingRetailerTargets(
  curated: ScraperTarget[],
  exaKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<ScraperTarget[]> {
  const curatedPairs = new Set(curated.map(target => `${target.expected_product_id}\0${target.merchant_id}`));
  const discovered: ScraperTarget[] = [];
  let searches = 0;
  const products = catalog.filter(item => item.active).sort((a, b) => Number(b.priority === 'priority') - Number(a.priority === 'priority') || a.name.localeCompare(b.name));
  for (const product of products) {
    for (const merchant of DISCOVERY_MERCHANTS) {
      if (curatedPairs.has(`${product.id}\0${merchant.merchant_id}`)) continue;
      if (searches >= DISCOVERY_SEARCH_LIMIT) return discovered;
      searches += 1;
      const urls = await searchExaRetailerUrls(`${product.brand} ${product.name} ${merchant.merchant_name}`, merchant.hosts, exaKey, fetchImpl);
      const candidate = urls.find(url => approvedHost(url, merchant.hosts) && merchant.pdp.test(url));
      if (!candidate) continue;
      discovered.push({
        merchant_id: merchant.merchant_id,
        merchant_name: merchant.merchant_name,
        url: candidate,
        expected_product_id: product.id,
        source_product_id: '',
        accepted_sellers: merchant.accepted_sellers,
        allow_implicit_first_party: merchant.allow_implicit_first_party
      });
    }
  }
  return discovered;
}

export async function collectScraperRetailers(
  targets?: ScraperTarget[],
  options: ScraperCollectOptions = {}
): Promise<CollectorResult> {
  const nimbleKey = options.nimbleKey ?? process.env.NIMBLE_API_KEY ?? '';
  const webcrawlKey = options.webcrawlKey ?? process.env.WEBCRAWL_API_KEY ?? '';
  const exaKey = options.exaKey ?? process.env.EXA_API_KEY ?? '';
  const fetchImpl = options.fetchImpl ?? fetch;
  const observations: RawObservation[] = [], errors: string[] = [];
  if (!nimbleKey && !webcrawlKey) {
    return {
      source: SOURCE, method: METHOD, status: 'success', observations, matched_products: 0,
      errors: ['NIMBLE_API_KEY and WEBCRAWL_API_KEY are absent; scraper collection skipped']
    };
  }
  const curated = targets ?? loadScraperTargets();
  const keys = { nimbleKey, webcrawlKey };
  for (const target of curated) await collectTarget(target, keys, fetchImpl, observations, errors);
  if (options.discover) {
    if (!exaKey) errors.push('EXA_API_KEY is absent; discovery skipped');
    else {
      try {
        const discovered = await discoverMissingRetailerTargets(curated, exaKey, fetchImpl);
        for (const target of discovered) await collectTarget(target, keys, fetchImpl, observations, errors);
      } catch (error) {
        errors.push(`Exa discovery: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  const accepted = observations.filter(item => item.collection_status === 'success' || item.collection_status === 'unavailable');
  return {
    source: SOURCE, method: METHOD,
    status: accepted.length === 0 ? 'failed' : errors.length ? 'partial' : 'success',
    observations, matched_products: new Set(accepted.filter(item => item.matched_product_id).map(item => item.matched_product_id)).size,
    errors
  };
}
